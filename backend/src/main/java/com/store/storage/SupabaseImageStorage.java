package com.store.storage;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * Uploads to a PUBLIC Supabase Storage bucket. The service key stays on the backend;
 * the browser only ever sees the public URL.
 */
public class SupabaseImageStorage implements ImageStorage {

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final String baseUrl;
    private final String serviceKey;
    private final String bucket;

    public SupabaseImageStorage(String baseUrl, String serviceKey, String bucket) {
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.serviceKey = serviceKey;
        this.bucket = bucket;
    }

    @Override
    public String save(String path, byte[] bytes, String contentType) {
        HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/storage/v1/object/" + bucket + "/" + path))
            .timeout(Duration.ofSeconds(60))
            .header("Authorization", "Bearer " + serviceKey)
            .header("apikey", serviceKey)
            .header("Content-Type", contentType)
            .header("Cache-Control", "max-age=31536000")   // names are random and never reused
            .header("x-upsert", "false")
            .POST(HttpRequest.BodyPublishers.ofByteArray(bytes))
            .build();
        try {
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() / 100 != 2) {
                throw new IllegalStateException("Supabase upload failed: " + res.statusCode() + " " + res.body());
            }
        } catch (IOException e) {
            throw new IllegalStateException("Supabase upload failed", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Upload interrupted", e);
        }
        return baseUrl + "/storage/v1/object/public/" + bucket + "/" + path;
    }
}
