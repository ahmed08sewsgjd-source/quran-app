package com.ahmedsewsy.assistant;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.util.Log;

/** Streams Quran audio from the public mp3quran.net servers, and remembers where it was. */
public class QuranPlayer {

    private static final String TAG = "QuranPlayer";

    public interface Listener {
        void onPlaying(int surah, String reciterName, String url);
        void onPaused(int surah);
        void onStopped();
        void onError(String message);
    }

    private final Listener listener;
    private MediaPlayer mp;
    private int surah;
    private String reciterKey = Reciters.defaultReciter().key;
    private boolean prepared;
    private boolean paused;

    public QuranPlayer(Context context, Listener listener) {
        this.listener = listener;
    }

    public boolean isActive() {
        return mp != null;
    }

    public boolean isPaused() {
        return paused;
    }

    public int surah() {
        return surah;
    }

    public String reciterKey() {
        return reciterKey;
    }

    public void play(String newReciterKey, int surahNumber) {
        if (newReciterKey != null) reciterKey = newReciterKey;
        if (surahNumber >= 1 && surahNumber <= Surahs.count()) surah = surahNumber;
        if (surah < 1) surah = 1;
        release();
        final Reciters.Reciter r = Reciters.byKey(reciterKey);
        final String url = Reciters.url(r, surah);
        final int playing = surah;
        Log.i(TAG, "play " + url);
        try {
            MediaPlayer p = new MediaPlayer();
            p.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build());
            p.setDataSource(url);
            p.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
                @Override
                public void onPrepared(MediaPlayer mediaPlayer) {
                    prepared = true;
                    paused = false;
                    mediaPlayer.start();
                    Log.i(TAG, "started " + url);
                    listener.onPlaying(playing, r.name, url);
                }
            });
            p.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override
                public void onCompletion(MediaPlayer mediaPlayer) {
                    int next = playing + 1;
                    Log.i(TAG, "completed surah " + playing + ", next " + next);
                    if (next <= Surahs.count()) {
                        play(null, next);
                    } else {
                        release();
                        listener.onStopped();
                    }
                }
            });
            p.setOnErrorListener(new MediaPlayer.OnErrorListener() {
                @Override
                public boolean onError(MediaPlayer mediaPlayer, int what, int extra) {
                    Log.w(TAG, "error " + what + "/" + extra + " for " + url);
                    release();
                    listener.onError("مش قادر أجيب الصوت، يمكن النت واقف");
                    return true;
                }
            });
            p.prepareAsync();
            mp = p;
        } catch (Exception e) {
            Log.w(TAG, "failed to start " + url, e);
            release();
            listener.onError("مش قادر أشغّل السورة");
        }
    }

    public boolean pause() {
        if (mp != null && prepared && !paused) {
            try {
                mp.pause();
                paused = true;
                listener.onPaused(surah);
                return true;
            } catch (Exception e) {
                Log.w(TAG, "pause failed", e);
            }
        }
        return false;
    }

    public boolean resume() {
        if (mp != null && prepared && paused) {
            try {
                mp.start();
                paused = false;
                Reciters.Reciter r = Reciters.byKey(reciterKey);
                listener.onPlaying(surah, r.name, Reciters.url(r, surah));
                return true;
            } catch (Exception e) {
                Log.w(TAG, "resume failed", e);
            }
        }
        return false;
    }

    public void stop() {
        release();
        listener.onStopped();
    }

    private void release() {
        prepared = false;
        paused = false;
        if (mp != null) {
            try {
                mp.reset();
                mp.release();
            } catch (Exception ignored) {
            }
            mp = null;
        }
    }
}
