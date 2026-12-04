package com.store.common;

import java.sql.SQLException;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;

/** Every error leaves the API as {"error": "message"}. */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static ResponseEntity<Map<String, String>> body(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("error", message));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> status(ResponseStatusException e) {
        HttpStatus status = HttpStatus.resolve(e.getStatusCode().value());
        return body(status == null ? HttpStatus.INTERNAL_SERVER_ERROR : status,
            e.getReason() == null ? "حدث خطأ" : e.getReason());
    }

    /** Field names the admin sees, in Arabic. Unknown fields fall back to a generic phrase. */
    private static final Map<String, String> FIELDS = Map.ofEntries(
        Map.entry("phone", "رقم الهاتف"), Map.entry("password", "كلمة السر"),
        Map.entry("name", "اسم الموديل"), Map.entry("description", "الوصف"), Map.entry("categoryId", "التصنيف"),
        Map.entry("wholesalePrice", "سعر الجملة"), Map.entry("salePrice", "سعر البيع"),
        Map.entry("color", "اللون"), Map.entry("size", "المقاس"), Map.entry("sku", "SKU"),
        Map.entry("initialQty", "الكمية"), Map.entry("lowStockThreshold", "حد التنبيه"),
        Map.entry("delta", "الكمية"), Map.entry("reason", "السبب"), Map.entry("note", "الملاحظة"),
        Map.entry("url", "رابط الصورة"), Map.entry("kind", "نوع الصورة"),
        Map.entry("customerName", "اسم الزبونة"), Map.entry("governorate", "المحافظة"), Map.entry("address", "العنوان"),
        Map.entry("deliveryFee", "رسوم التوصيل"), Map.entry("deliveryCost", "تكلفة المندوب"),
        Map.entry("deliveryNotes", "ملاحظات التوصيل"), Map.entry("paymentMethod", "طريقة الدفع"),
        Map.entry("paymentStatus", "حالة الدفع"), Map.entry("status", "الحالة"), Map.entry("notes", "الملاحظات"),
        Map.entry("items", "القطع"), Map.entry("qty", "الكمية"), Map.entry("variantId", "القطعة"),
        Map.entry("proofUrl", "صورة التحويل"));

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalid(MethodArgumentNotValidException e) {
        var fe = e.getBindingResult().getFieldError();
        if (fe == null) return body(HttpStatus.BAD_REQUEST, "بيانات غير صالحة");
        // "items[0].qty" -> "qty"
        String field = fe.getField().replaceAll(".*\\.", "").replaceAll("\\[\\d+]", "");
        String label = "«" + FIELDS.getOrDefault(field, field) + "»";
        String code = fe.getCode() == null ? "" : fe.getCode();
        String msg = switch (code) {
            case "NotNull", "NotBlank", "NotEmpty" -> label + " مطلوب";
            case "Min", "DecimalMin" -> label + " أقل من المسموح";
            case "Max", "DecimalMax" -> label + " أكبر من المسموح";
            case "Size" -> label + " أطول من المسموح";
            case "Digits" -> label + " رقم غير صالح (خانتان عشريتان على الأكثر)";
            default -> label + " غير صالح";
        };
        return body(HttpStatus.BAD_REQUEST, msg);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, String>> unreadable(HttpMessageNotReadableException e) {
        return body(HttpStatus.BAD_REQUEST, "بيانات غير صالحة، تأكد من الحقول وحاول مرة ثانية");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<Map<String, String>> typeMismatch(MethodArgumentTypeMismatchException e) {
        return body(HttpStatus.BAD_REQUEST, "قيمة غير صالحة: " + e.getName());
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> tooLarge(MaxUploadSizeExceededException e) {
        return body(HttpStatus.PAYLOAD_TOO_LARGE, "حجم الصورة أكبر من 10 ميغابايت");
    }

    @ExceptionHandler({MissingServletRequestPartException.class, MultipartException.class})
    ResponseEntity<Map<String, String>> missingPart(Exception e) {
        return body(HttpStatus.BAD_REQUEST, "لم يتم إرسال ملف");
    }

    /** The database refused the write. Only a unique-key clash is really a duplicate. */
    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<Map<String, String>> integrity(DataIntegrityViolationException e) {
        String state = null;
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql && sql.getSQLState() != null) { state = sql.getSQLState(); break; }
        }
        if ("23505".equals(state)) {
            return body(HttpStatus.CONFLICT, "هذه القيمة موجودة مسبقاً (نفس اللون والمقاس لنفس الموديل، أو نفس الـ SKU)");
        }
        if ("22003".equals(state)) return body(HttpStatus.BAD_REQUEST, "الرقم أكبر من المسموح");
        if ("22001".equals(state)) return body(HttpStatus.BAD_REQUEST, "النص أطول من المسموح");
        return body(HttpStatus.BAD_REQUEST, "لا يمكن حفظ هذه القيم، تأكد من الحقول وحاول مرة ثانية");
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ResponseEntity<Map<String, String>> conflict(ObjectOptimisticLockingFailureException e) {
        return body(HttpStatus.CONFLICT, "تم تعديل هذا السجل من مستخدم آخر، أعد تحميل الصفحة وحاول مرة ثانية");
    }
}
