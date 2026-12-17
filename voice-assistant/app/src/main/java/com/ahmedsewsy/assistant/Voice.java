package com.ahmedsewsy.assistant;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

/**
 * Plays his own recorded lines.
 *
 * <p>Every fixed sentence the assistant says is a recording, carried inside the APK as
 * {@code res/raw/lNN_name.mp3}. A line that has no recording yet falls back to the phone's voice,
 * so the app never goes silent while a recording is missing. Sentences with a hole in them (the
 * time, a surah name, an answer from an AI service) stay on the phone's voice.</p>
 */
public class Voice {

    private static final String TAG = "Voice";

    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private Runnable onFinished;

    public Voice(Context context) {
        this.context = context.getApplicationContext();
    }

    /** Resource id for a line key like "02_ack", or 0 when that line is not bundled yet. */
    private int resId(String key) {
        return context.getResources().getIdentifier("l" + key, "raw", context.getPackageName());
    }

    public boolean has(String key) {
        return resId(key) != 0;
    }

    /**
     * Plays one recorded line. Returns false when there is no recording for it, so the caller can
     * say the fallback text instead.
     */
    public boolean play(String key, Runnable finished) {
        int id = resId(key);
        if (id == 0) {
            Log.i(TAG, "no recording for " + key);
            return false;
        }
        stop();
        onFinished = finished;
        try {
            MediaPlayer p = new MediaPlayer();
            p.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            p.setDataSource(context.getResources().openRawResourceFd(id));
            p.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
                @Override
                public void onPrepared(MediaPlayer mediaPlayer) {
                    mediaPlayer.start();
                }
            });
            p.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override
                public void onCompletion(MediaPlayer mediaPlayer) {
                    release();
                    fireFinished();
                }
            });
            p.setOnErrorListener(new MediaPlayer.OnErrorListener() {
                @Override
                public boolean onError(MediaPlayer mediaPlayer, int what, int extra) {
                    Log.w(TAG, "recording failed to play " + key + " (" + what + "/" + extra + ")");
                    release();
                    fireFinished();
                    return true;
                }
            });
            p.prepareAsync();
            player = p;
            Log.i(TAG, "playing " + key);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "could not open recording " + key, e);
            release();
            return false;
        }
    }

    public void stop() {
        release();
    }

    private void release() {
        if (player != null) {
            try {
                player.reset();
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }
    }

    private void fireFinished() {
        final Runnable r = onFinished;
        onFinished = null;
        if (r != null) main.post(r);
    }
}
