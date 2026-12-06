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
        Map.entry("proofUrl", "صورة التحويل"),
        Map.entry("fullName", "الاسم"), Map.entry("hiredAt", "تاريخ التعيين"),
        Map.entry("currentPassword", "كلمة السر الحالية"), Map.entry("newPassword", "كلمة السر الجديدة"),
        Map.entry("shifts", "أيام الدوام"), Map.entry("weekday", "اليوم"), Map.entry("startTime", "بداية الدوام"),
        Map.entry("endTime", "نهاية الدوام"), Map.entry("fromDate", "بداية الإجازة"), Map.entry("toDate", "نهاية الإجازة"),
        Map.entry("approve", "القرار"), Map.entry("platform", "المنصة"), Map.entry("startDate", "تاريخ البداية"),
        Map.entry("endDate", "تاريخ النهاية"), Map.entry("cost", "التكلفة"), Map.entry("messagesCount", "عدد الرسائل"),
        Map.entry("commentsCount", "عدد التعليقات"), Map.entry("body", "نص الملاحظة"), Map.entry("audience", "لمن تظهر"),
        Map.entry("showUntil", "تاريخ الإخفاء"), Map.entry("cliqAlias", "اسم كليك"),
        Map.entry("storeWhatsapp", "واتساب المتجر"), Map.entry("myPassword", "كلمة السر الخاصة بك"));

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
            case "Size" -> tooShort(fe) ? label + " أقصر من المسموح" + minHint(fe) : label + " أطول من المسموح";
            case "Digits" -> label + " رقم غير صالح (خانتان عشريتان على الأكثر)";
            default -> label + " غير صالح";
        };
        return body(HttpStatus.BAD_REQUEST, msg);
    }

    /** @Size arguments are [field, max, min]. */
    private static boolean tooShort(org.springframework.validation.FieldError fe) {
        Object v = fe.getRejectedValue();
        int len = v instanceof CharSequence cs ? cs.length() : v instanceof java.util.Collection<?> c ? c.size() : -1;
        Object[] a = fe.getArguments();
        return len >= 0 && a != null && a.length >= 3 && a[2] instanceof Integer min && len < min;
    }

    private static String minHint(org.springframework.validation.FieldError fe) {
        Object[] a = fe.getArguments();
        return a != null && a.length >= 3 && a[2] instanceof Integer min && min > 1 ? " (" + min + " على الأقل)" : "";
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
        int code = 0;
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql && sql.getSQLState() != null) {
                state = sql.getSQLState();
                code = sql.getErrorCode();
                break;
            }
        }
        // MySQL / MariaDB: 1062 duplicate key, 1264 number out of range, 1406 text too long
        if (code == 1062) state = "23505";
        else if (code == 1264) state = "22003";
        else if (code == 1406) state = "22001";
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

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(ApiExceptionHandler.class);

    /** Anything unexpected: logged in full for us, one plain sentence for the user. */
    @ExceptionHandler(Exception.class)
    ResponseEntity<Map<String, String>> unexpected(Exception e) throws Exception {
        // let Spring answer its own web errors (404 for unknown paths, 405, 406...) as before
        if (e instanceof org.springframework.web.ErrorResponse) throw e;
        if (e instanceof org.springframework.security.access.AccessDeniedException) throw e;
        log.error("Unexpected error", e);
        return body(HttpStatus.INTERNAL_SERVER_ERROR, "حدث خطأ غير متوقع. حاول مرة ثانية، وإذا تكرر أخبر المدير.");
    }
}
