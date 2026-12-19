package com.vertice.sistemas;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class VerticeSistemasApplication {

    public static void main(String[] args) {
        SpringApplication.run(VerticeSistemasApplication.class, args);
    }
}
