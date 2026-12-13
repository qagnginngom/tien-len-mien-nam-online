/**
 * Ephemeral Live Presence Reporter (PeerJS)
 * Connects ONLY when admin.html is currently open — stores nothing on any server.
 */

export const ADMIN_PEER_ID = 'tlmn13-admin-monitor-qagnginngom';

export function detectDeviceInfo() {
  const ua = navigator.userAgent || '';
  let os = 'Không rõ';
  let deviceType = 'PC';

  if (/iPhone/i.test(ua)) {
    os = 'iPhone (iOS)';
    deviceType = 'Mobile';
  } else if (/iPad/i.test(ua)) {
    os = 'iPad (iPadOS)';
    deviceType = 'Tablet';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    deviceType = /Mobile/i.test(ua) ? 'Mobile' : 'Tablet';
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  const screenStr = `${window.screen?.width || 0}×${window.screen?.height || 0}`;
  return {
    deviceType,
    os,
    browser,
    screen: screenStr,
    label: `${os} • ${browser}`
  };
}

export class PresenceReporter {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.joinedAt = Date.now();
    this.device = detectDeviceInfo();
    this.retryTimer = null;
    this.state = {
      name: 'Khách',
      status: 'Đang ở sảnh',
      roomCode: '',
      role: '',
      round: 0,
      scoreText: ''
    };
  }

  start() {
    if (typeof window.Peer === 'undefined') return;
    try {
      this.peer = new window.Peer({ debug: 0 });
      this.peer.on('open', () => {
        this.connectToAdmin();
        this.retryTimer = setInterval(() => {
          if (!this.conn || !this.conn.open) {
            this.connectToAdmin();
          }
        }, 7000);
      });
      this.peer.on('error', () => {
        // Silently ignore when admin.html is not open
      });
    } catch {
      // Non-critical
    }

    window.addEventListener('beforeunload', () => {
      try {
        if (this.conn && this.conn.open) this.conn.close();
        if (this.peer) this.peer.destroy();
      } catch {}
    });
  }

  connectToAdmin() {
    if (!this.peer || this.peer.destroyed || this.peer.disconnected) return;
    if (this.conn && this.conn.open) return;

    try {
      const conn = this.peer.connect(ADMIN_PEER_ID, { reliable: true });
      this.conn = conn;

      conn.on('open', () => {
        this.sendUpdate();
      });

      conn.on('data', msg => {
        if (msg && msg.type === 'PING') {
          this.sendUpdate();
        }
      });

      conn.on('close', () => {
        if (this.conn === conn) this.conn = null;
      });

      conn.on('error', () => {
        if (this.conn === conn) this.conn = null;
      });
    } catch {
      this.conn = null;
    }
  }

  update(partial) {
    this.state = { ...this.state, ...partial };
    this.sendUpdate();
  }

  sendUpdate() {
    if (!this.conn || !this.conn.open) return;
    try {
      this.conn.send({
        type: 'PRESENCE',
        payload: {
          ...this.state,
          joinedAt: this.joinedAt,
          device: this.device,
          updatedAt: Date.now()
        }
      });
    } catch {}
  }
}
