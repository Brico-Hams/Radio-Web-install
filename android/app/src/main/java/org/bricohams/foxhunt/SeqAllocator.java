package org.bricohams.foxhunt;

import java.io.IOException;

/**
 * Monotonic per-node sequence with block reservation, like the beacon's allocator: the highest sequence that may have
 * been handed out is persisted BEFORE it is used, so a crash or restart can skip numbers but never reuse one.
 */
final class SeqAllocator {
    static final int BLOCK = 32;

    interface Persist {
        long load() throws IOException;
        void save(long reservedUpTo) throws IOException;
    }

    private final Persist persist;
    private long next, reserved;

    SeqAllocator(Persist persist) throws IOException {
        this.persist = persist;
        this.reserved = persist.load();
        this.next = reserved + 1;
    }

    synchronized long next() throws IOException {
        if (next > reserved) {
            long newReserved = next + BLOCK - 1;
            if (newReserved > 0xFFFFFFFFL) throw new IllegalStateException("Secuencia agotada: reenrola el nodo");
            persist.save(newReserved);
            reserved = newReserved;
        }
        return next++;
    }
}
