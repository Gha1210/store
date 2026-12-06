package com.store;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class StoreApplication {
    // MySQL DATETIME has no time zone: the app reads and writes every timestamp as UTC.
    static { java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC")); }

    public static void main(String[] args) {
        SpringApplication.run(StoreApplication.class, args);
    }
}
