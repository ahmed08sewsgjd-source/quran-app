package com.ahmedsewsy.assistant;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class RecitersTest {

    @Test
    public void buildsTheSurahUrl() {
        assertEquals("https://server10.mp3quran.net/minsh/036.mp3",
                Reciters.url(Reciters.byKey("minsh"), 36));
        assertEquals("https://server8.mp3quran.net/afs/001.mp3",
                Reciters.url(Reciters.defaultReciter(), 1));
    }

    @Test
    public void findsTheReciterHeNamed() {
        assertNotNull(Reciters.detect(ArabicText.normalize("بصوت المنشاوي")));
        assertEquals("minsh", Reciters.detect(ArabicText.normalize("بصوت المنشاوي")).key);
        assertEquals("sds", Reciters.detect(ArabicText.normalize("عبد الرحمن السديس")).key);
        assertNull(Reciters.detect(ArabicText.normalize("شغل قرآن")));
    }

    @Test
    public void everyReciterHasAUsableUrl() {
        for (Reciters.Reciter r : Reciters.ALL) {
            assertTrue(r.baseUrl.startsWith("https://"));
            assertTrue(Reciters.url(r, 1).endsWith("/001.mp3"));
        }
    }
}
