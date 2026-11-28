package org.bricohams.radiolink;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/** App-private snapshot file with atomic replace and one previous generation kept as .bak. */
final class SnapshotStore {
    private final File file;

    SnapshotStore(File dir) {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IllegalStateException("No se pudo crear " + dir);
        this.file = new File(dir, "radio-snapshot.json");
    }

    void save(SnapshotCodec.Snapshot snapshot) throws IOException {
        byte[] bytes = SnapshotCodec.toJson(snapshot).getBytes(StandardCharsets.UTF_8);
        SnapshotCodec.fromJson(new String(bytes, StandardCharsets.UTF_8)); // never persist something we cannot read back
        File tmp = new File(file.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(bytes);
            out.getFD().sync();
        }
        if (file.exists()) Files.move(file.toPath(), new File(file.getPath() + ".bak").toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        Files.move(tmp.toPath(), file.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE);
    }

    /** Returns null when no snapshot exists; throws when the stored file is invalid. */
    SnapshotCodec.Snapshot load() throws IOException {
        if (!file.exists()) return null;
        return SnapshotCodec.fromJson(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
    }
}
