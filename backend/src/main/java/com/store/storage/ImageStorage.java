package com.store.storage;

/** Saves an uploaded image and returns the public URL to put in product_images.url. */
public interface ImageStorage {
    String save(String path, byte[] bytes, String contentType);
}
