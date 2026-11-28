// Captura: galeria, app de câmera nativo (input capture) e câmera ao vivo (getUserMedia).
import { toast } from './ui.js';

export class Capture {
  constructor({ galleryInput, cameraInput, video, onFile, onLiveStart, onLiveStop }) {
    Object.assign(this, { galleryInput, cameraInput, video, onFile, onLiveStart, onLiveStop });
    this.stream = null;
    this.facing = 'environment';
    for (const inp of [galleryInput, cameraInput]) {
      inp.addEventListener('change', () => {
        const f = inp.files?.[0];
        if (f) onFile(f);
        inp.value = '';
      });
    }
  }

  get live() { return !!this.stream; }
  openGallery() { this.galleryInput.click(); }
  openNativeCamera() { this.cameraInput.click(); }

  async startLive() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('Câmera ao vivo indisponível (requer HTTPS). Abrindo o app de câmera…');
      this.openNativeCamera();
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: this.facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      this.onLiveStart(this.video);
      return true;
    } catch (e) {
      console.warn(e);
      this.stream = null;
      toast('Sem permissão para a câmera. Abrindo o app de câmera…');
      this.openNativeCamera();
      return false;
    }
  }

  async flip() {
    this.facing = this.facing === 'environment' ? 'user' : 'environment';
    if (this.stream) { this.stopLive(true); await this.startLive(); }
  }

  /** Tenta foto em resolução máxima (ImageCapture); senão usa o quadro do vídeo. */
  async takePhoto(fallbackFrame) {
    const track = this.stream?.getVideoTracks?.()[0];
    if (track && 'ImageCapture' in window) {
      try {
        const blob = await new window.ImageCapture(track).takePhoto();
        return blob;
      } catch { /* usa quadro */ }
    }
    const c = fallbackFrame();
    return c ? new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95)) : null;
  }

  stopLive(silent = false) {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    if (!silent) this.onLiveStop();
  }
}
