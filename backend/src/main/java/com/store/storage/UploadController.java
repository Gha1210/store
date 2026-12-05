package com.store.storage;

import java.io.IOException;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * Uploads one image file and gets back its public URL. The URL is then saved through the
 * normal product image endpoints, so the catalog code does not change.
 */
@RestController
public class UploadController {

    private static final Logger log = LoggerFactory.getLogger(UploadController.class);

    private final ImageStorage storage;

    public UploadController(ImageStorage storage) {
        this.storage = storage;
    }

    @PostMapping("/api/admin/uploads/images")
    public Map<String, String> upload(@RequestParam("file") MultipartFile file) throws IOException {
        return save(file, "products");
    }

    /** Staff upload CliQ transfer screenshots for the orders they handle. */
    @PostMapping("/api/staff/uploads/images")
    public Map<String, String> uploadProof(@RequestParam("file") MultipartFile file) throws IOException {
        return save(file, "proofs");
    }

    private Map<String, String> save(MultipartFile file, String folder) throws IOException {
        if (file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "الملف فارغ");
        }
        byte[] bytes = file.getBytes();
        String ext = detect(bytes);   // trust the file's bytes, not its name or the browser's content type
        if (ext == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "نوع الصورة غير مدعوم (JPG أو PNG أو WEBP فقط)");
        }
        LocalDate d = LocalDate.now();
        String path = "%s/%d/%02d/%s.%s".formatted(folder, d.getYear(), d.getMonthValue(), UUID.randomUUID(), ext);
        try {
            return Map.of("url", storage.save(path, bytes, "image/" + (ext.equals("jpg") ? "jpeg" : ext)));
        } catch (RuntimeException e) {
            log.error("Image upload failed", e);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "تعذر حفظ الصورة، حاول مرة ثانية");
        }
    }

    static String detect(byte[] b) {
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "jpg";
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G'
            && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) return "png";
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
            && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "webp";
        return null;
    }
}
