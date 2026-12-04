package com.store.storage;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Development only: files go to a local folder and the backend serves them at /uploads/**.
 * Not for Render (its disk is wiped on every deploy) — set the SUPABASE_* variables there.
 */
public class LocalImageStorage implements ImageStorage {

    private final Path root;
    private final String publicBaseUrl;

    public LocalImageStorage(Path root, String publicBaseUrl) {
        this.root = root.toAbsolutePath().normalize();
        this.publicBaseUrl = publicBaseUrl.replaceAll("/+$", "");
    }

    public Path root() { return root; }

    @Override
    public String save(String path, byte[] bytes, String contentType) {
        Path target = root.resolve(path).normalize();
        if (!target.startsWith(root)) throw new IllegalArgumentException("Bad path");
        try {
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return publicBaseUrl + "/uploads/" + path;
    }
}
