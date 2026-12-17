package com.ahmedsewsy.assistant;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ArabicTextTest {

    @Test
    public void stripsDiacriticsAndUnifiesLetters() {
        assertEquals("بسم الله الرحمن الرحيم",
                ArabicText.normalize("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ"));
        assertEquals("احمد", ArabicText.normalize("أحمد"));
        assertEquals("مصطفي", ArabicText.normalize("مصطفى"));
        assertEquals("صلاه", ArabicText.normalize("صلاة"));
    }

    @Test
    public void turnsArabicDigitsIntoAscii() {
        assertEquals("بعد 10 دقايق", ArabicText.normalize("بعد ١٠ دقايق"));
    }

    @Test
    public void writesAsciiDigitsAsArabic() {
        assertEquals("١٨", ArabicText.arabicDigits(18));
        assertEquals("١٤٤٥", ArabicText.arabicDigits("1445"));
    }

    @Test
    public void dropsPunctuation() {
        assertEquals("شغل قران", ArabicText.normalize("شغّل قرآن!"));
    }

    @Test
    public void hasAnyMatchesInsideWords() {
        assertTrue(ArabicText.hasAny(ArabicText.normalize("أوقف الصوت"), "وقف"));
    }
}
