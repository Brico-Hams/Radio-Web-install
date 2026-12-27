package org.bricohams.foxhunt;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.nfc.Tag;
import android.os.Bundle;
import android.os.Looper;
import android.widget.TextView;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import org.bricohams.radio.R;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28, qualifiers = "es")
public class FoxHuntActivityTest {
    private static final byte[] TAG = {0x04, (byte) 0xA2, 0x3B, 0x1C};

    private static File queueFile() {
        return new File(RuntimeEnvironment.getApplication().getFilesDir(), "foxqueue.json");
    }

    @Test public void aHundredUnsentEventsSurviveReopeningTheScreen() throws Exception {
        FoxQueue q = new FoxQueue(500);
        FoxHuntEngine e = new FoxHuntEngine("A1B2C3D4E5F6", new byte[32], new SeqAllocator(new SeqAllocator.Persist() {
            public long load() { return 0; }
            public void save(long v) { }
        }), q);
        e.setGame(new GameConfig("g1", "Test", "EA1ABC", 0, 0, java.util.Collections.singletonMap("04:A2:3B:1C", "F1")));
        for (int i = 0; i < 100; i++) e.onTag(TAG, PhoneFix.NONE, true, 1788000000L, i * 10_000L);
        Files.write(queueFile().toPath(), q.toJson().getBytes(StandardCharsets.UTF_8));
        ActivityController<FoxHuntActivity> c = Robolectric.buildActivity(FoxHuntActivity.class).setup();
        assertNotNull(ReflectionHelpers.getField(c.get(), "engine"));
        assertEquals(100, ReflectionHelpers.<FoxQueue>getField(c.get(), "queue").size());
        c.pause().stop().destroy();
    }

    @Test public void anUnreadableQueueIsReportedAndNeitherTapNorSyncCrashes() throws Exception {
        byte[] broken = "{\"schema\":1,\"entries\":[".getBytes(StandardCharsets.UTF_8);
        Files.write(queueFile().toPath(), broken);
        ActivityController<FoxHuntActivity> c = Robolectric.buildActivity(FoxHuntActivity.class).setup();
        FoxHuntActivity activity = c.get();
        assertNull(ReflectionHelpers.getField(activity, "engine"));
        Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        java.util.concurrent.atomic.AtomicReference<Throwable> crash = new java.util.concurrent.atomic.AtomicReference<>();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> crash.set(error));
        try {
            Tag tag = ReflectionHelpers.callStaticMethod(Tag.class, "createMockTag", ClassParameter.from(byte[].class, TAG),
                    ClassParameter.from(int[].class, new int[0]), ClassParameter.from(Bundle[].class, new Bundle[0]));
            activity.onTagDiscovered(tag);
            ReflectionHelpers.<android.widget.EditText>getField(activity, "url").setText("https://example.org");
            ReflectionHelpers.callInstanceMethod(activity, "syncNow");
            ExecutorService io = ReflectionHelpers.getField(activity, "io");
            io.shutdown();
            assertTrue(io.awaitTermination(10, TimeUnit.SECONDS));
            Shadows.shadowOf(Looper.getMainLooper()).idle();
        } finally {
            Thread.setDefaultUncaughtExceptionHandler(previous);
        }
        assertNull(crash.get());
        String prefix = activity.getString(R.string.fox_node_error, "");
        assertTrue(ReflectionHelpers.<TextView>getField(activity, "log").getText().toString().contains(prefix));
        assertEquals(new String(broken, StandardCharsets.UTF_8), new String(Files.readAllBytes(queueFile().toPath()), StandardCharsets.UTF_8));
        c.pause().stop().destroy();
    }
}
