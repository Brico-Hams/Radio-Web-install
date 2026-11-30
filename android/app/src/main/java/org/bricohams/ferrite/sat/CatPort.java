package org.bricohams.ferrite.sat;

import java.io.IOException;

/**
 * Radio-side operations used by a satellite pass. There is deliberately no PTT operation: transmit
 * stays under the operator's physical control.
 */
public interface CatPort {
    /** Takes CAT priority (for Ferrite: verifies the link is authorised and selects the slot). False when denied. */
    boolean acquire();

    /** Programs RX (Hz) and optional split TX (Hz, 0 = none) and verifies the radio's read-back. */
    void tune(long rxHz, long txHz) throws IOException;

    /** Gives CAT priority back so the manual controls work again. Must not throw; best effort when the link is gone. */
    void release();
}
