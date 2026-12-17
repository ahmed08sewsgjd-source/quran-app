package com.ahmedsewsy.assistant;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class WakeWordTest {

    @Test
    public void hearsThePlainWakeWord() {
        assertTrue(WakeWord.contains("يا عز"));
        assertTrue(WakeWord.contains("يا عز شغل قرآن"));
        assertTrue(WakeWord.contains("ياعز"));
    }

    @Test
    public void hearsTheLikelyMishearings() {
        assertTrue(WakeWord.contains("يا عزيز"));
        assertTrue(WakeWord.contains("يا عزو"));
        assertTrue(WakeWord.contains("يعز"));
    }

    @Test
    public void doesNotFireOnOrdinarySpeech() {
        assertFalse(WakeWord.contains("شغل قرآن"));
        assertFalse(WakeWord.contains("الساعة كام"));
        assertFalse(WakeWord.contains(""));
    }

    @Test
    public void keepsTheCommandThatFollowedTheWakeWord() {
        assertEquals("شغل قران", WakeWord.strip("يا عز شغل قرآن"));
        assertEquals("الساعه كام", WakeWord.strip("يا عزيز الساعة كام"));
        assertEquals("", WakeWord.strip("يا عز"));
    }
}
