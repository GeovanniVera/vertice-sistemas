package com.vertice.sistemas.core;

import java.util.Random;

/**
 * Deterministic pseudo-random number generator with explicit seed.
 * All simulation engines must use this instead of Math.random().
 */
public class SeededRng {
    private final long seed;
    private final Random random;

    public SeededRng(long seed) {
        this.seed = seed;
        this.random = new Random(seed);
    }

    public long getSeed() {
        return seed;
    }

    public int nextInt(int bound) {
        return random.nextInt(bound);
    }

    public double nextDouble() {
        return random.nextDouble();
    }

    public boolean nextBoolean() {
        return random.nextBoolean();
    }
}
