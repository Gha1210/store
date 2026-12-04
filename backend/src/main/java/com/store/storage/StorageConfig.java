package com.store.storage;

import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Supabase Storage when SUPABASE_URL + SUPABASE_SERVICE_KEY are set, otherwise a local folder. */
@Configuration
public class StorageConfig implements WebMvcConfigurer {

    private static final Logger log = LoggerFactory.getLogger(StorageConfig.class);

    private final ObjectProvider<ImageStorage> storage;

    public StorageConfig(ObjectProvider<ImageStorage> storage) {
        this.storage = storage;
    }

    @Bean
    ImageStorage imageStorage(@Value("${app.storage.supabase-url}") String supabaseUrl,
                              @Value("${app.storage.supabase-service-key}") String serviceKey,
                              @Value("${app.storage.supabase-bucket}") String bucket,
                              @Value("${app.storage.local-dir}") String localDir,
                              @Value("${app.storage.public-base-url}") String publicBaseUrl) {
        if (!supabaseUrl.isBlank() && !serviceKey.isBlank()) {
            log.info("Images are stored in Supabase bucket '{}'", bucket);
            return new SupabaseImageStorage(supabaseUrl, serviceKey, bucket);
        }
        LocalImageStorage local = new LocalImageStorage(Path.of(localDir), publicBaseUrl);
        log.info("Images are stored locally in {} (development only)", local.root());
        return local;
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        if (storage.getObject() instanceof LocalImageStorage local) {
            registry.addResourceHandler("/uploads/**").addResourceLocations(local.root().toUri().toString());
        }
    }
}
