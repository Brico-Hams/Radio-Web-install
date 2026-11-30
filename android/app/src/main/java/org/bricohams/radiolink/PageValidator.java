package org.bricohams.radiolink;

/** Pure validation of Ferrite Link paging answers (USED bitmaps and READ_MANY continuation indexes). */
final class PageValidator {
    private PageValidator() {}

    /** Validates a READ_MANY continuation index. It must advance and may not pass the announced total. */
    static void checkContinuation(int first, int next, int total) {
        if (next <= first || next > total) throw new IllegalArgumentException("Índice de continuación no válido: " + first + " -> " + next + " (total " + total + ")");
    }

    /** Records must arrive with compact consecutive indexes. */
    static void checkContiguous(int expectedIndex, int actualIndex) {
        if (expectedIndex != actualIndex) throw new IllegalArgumentException("Índice no contiguo: esperado " + expectedIndex + ", recibido " + actualIndex);
    }

    /**
     * Validates one USED answer body (status removed): u16 total, u16 first index, bitmap.
     * Returns the next first index to request, or -1 when the bitmap is exhausted.
     */
    static int nextUsedStart(byte[] data, int requestedStart, int knownTotal) {
        if (data.length < 4) throw new IllegalArgumentException("Respuesta USED incompleta");
        int total = RadioRecords.bitmapCount(data);
        int start = RadioRecords.bitmapStart(data);
        if (start != requestedStart) throw new IllegalArgumentException("USED devolvió el bloque " + start + " en lugar de " + requestedStart);
        if (knownTotal >= 0 && total != knownTotal) throw new IllegalArgumentException("El total USED cambió durante la descarga: " + knownTotal + " -> " + total);
        int next = start + (data.length - 4) * 8;
        if (next >= total) return -1;
        if (next <= start) throw new IllegalArgumentException("USED no avanza: bloque vacío antes del total");
        return next;
    }

    static boolean isComplete(int announced, int received) { return announced == received; }
}
