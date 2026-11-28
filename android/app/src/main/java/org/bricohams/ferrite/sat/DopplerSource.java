package org.bricohams.ferrite.sat;

/** Doppler-corrected frequencies for a transponder at a given UTC instant. */
public interface DopplerSource {
    long rxHz(long downHz, long utcMillis);
    long txHz(long upHz, long utcMillis);
}
