import * as Tone from 'tone';

export const AMBIENCE_LABELS = {
  off: 'Off',
  rain: 'Rain',
  fire: 'Fire',
  ocean: 'Ocean',
} as const;

export type AmbienceId = keyof typeof AMBIENCE_LABELS;
type Sound = Exclude<AmbienceId, 'off'>;

export class Ambience {
  private output = new Tone.Gain(0).toDestination();
  private buffers = new Map<Sound, Promise<AudioBuffer>>();
  private player: Tone.Player | null = null;
  private selection = 0;

  setVolume(volume: number) {
    this.output.gain.rampTo(volume * 0.37, 0.12);
  }

  async select(sound: AmbienceId) {
    const selection = ++this.selection;
    if (sound === 'off') {
      this.stop();
      return;
    }

    let pending = this.buffers.get(sound);
    if (!pending) {
      pending = Tone.ToneAudioBuffer.load(`${import.meta.env.BASE_URL}ambience/${sound}.mp3`).catch((error) => {
        this.buffers.delete(sound);
        throw error;
      });
      this.buffers.set(sound, pending);
    }

    try {
      const buffer = await pending;
      if (selection !== this.selection) return;
      const next = new Tone.Player({
        url: buffer,
        loop: true,
        fadeIn: 0.45,
        fadeOut: 0.35,
        onstop: (player) => queueMicrotask(() => player.dispose()),
      }).connect(this.output);
      this.stop();
      this.player = next.start();
    } catch (error) {
      if (selection === this.selection) {
        this.stop();
        throw error;
      }
    }
  }

  private stop() {
    this.player?.stop();
    this.player = null;
  }
}
