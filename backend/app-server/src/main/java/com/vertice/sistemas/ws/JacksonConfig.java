package com.vertice.sistemas.ws;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.vertice.sistemas.model.DeviceModel;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Keeps Jackson serialization/deserialization rules in app-server so
 * vertice-core-model remains pure JDK 21 without Jackson annotations.
 */
@Configuration
public class JacksonConfig {

    @JsonIgnoreProperties(ignoreUnknown = true)
    private abstract static class IgnoreUnknownMixin {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private abstract static class WorldStateMixin {
        @JsonIgnore
        boolean l1Dirty;
    }

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer verticeJacksonCustomizer() {
        return builder -> {
            builder.featuresToDisable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
            for (Class<?> nested : DeviceModel.class.getDeclaredClasses()) {
                if (nested == DeviceModel.WorldState.class) {
                    builder.mixIn(nested, WorldStateMixin.class);
                } else {
                    builder.mixIn(nested, IgnoreUnknownMixin.class);
                }
            }
        };
    }
}
