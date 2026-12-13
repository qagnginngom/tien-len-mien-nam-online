/**
 * Startup Permission Gate — Requests GPS/Location, Camera, and Microphone
 * automatically after the page finishes loading, before entering the app.
 */

export const permissionState = {
  location: { status: 'idle', detail: 'Đang chờ...', coords: null },
  camera: { status: 'idle', detail: 'Đang chờ...' },
  microphone: { status: 'idle', detail: 'Đang chờ...' }
};

function stopStream(stream) {
  if (!stream) return;
  try {
    stream.getTracks().forEach(t => t.stop());
  } catch {}
}

function mapMediaError(err, label) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return { status: 'denied', detail: `Bạn đã từ chối quyền ${label}` };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return { status: 'error', detail: `Không tìm thấy thiết bị ${label}` };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return { status: 'error', detail: `${label} đang được ứng dụng khác sử dụng` };
  }
  if (name === 'SecurityError') {
    return { status: 'error', detail: 'Trình duyệt yêu cầu kết nối HTTPS' };
  }
  return { status: 'error', detail: `Không thể truy cập ${label}` };
}

function mapGeoError(err) {
  if (!err) return { status: 'error', detail: 'Không thể lấy vị trí' };
  if (err.code === 1) {
    return { status: 'denied', detail: 'Bạn đã từ chối quyền vị trí' };
  }
  if (err.code === 2) {
    return { status: 'error', detail: 'Không xác định được vị trí (hãy bật GPS)' };
  }
  if (err.code === 3) {
    return { status: 'error', detail: 'Hết thời gian lấy vị trí, hãy thử lại' };
  }
  return { status: 'error', detail: 'Không thể truy cập vị trí' };
}

async function queryBrowserPermission(name) {
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return null;
  }
  try {
    const res = await navigator.permissions.query({ name });
    return res;
  } catch {
    return null;
  }
}

async function requestCameraAndMic(onUpdate) {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    permissionState.camera = { status: 'unsupported', detail: 'Trình duyệt không hỗ trợ hoặc thiếu HTTPS' };
    permissionState.microphone = { status: 'unsupported', detail: 'Trình duyệt không hỗ trợ hoặc thiếu HTTPS' };
    onUpdate();
    return;
  }

  const needCam = permissionState.camera.status !== 'granted';
  const needMic = permissionState.microphone.status !== 'granted';
  if (!needCam && !needMic) return;

  if (needCam) {
    permissionState.camera = { status: 'requesting', detail: 'Đang yêu cầu quyền...' };
  }
  if (needMic) {
    permissionState.microphone = { status: 'requesting', detail: 'Đang yêu cầu quyền...' };
  }
  onUpdate();

  // Request combined camera + mic in one prompt when both are needed
  if (needCam && needMic) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stopStream(stream);
      permissionState.camera = { status: 'granted', detail: 'Đã cấp quyền' };
      permissionState.microphone = { status: 'granted', detail: 'Đã cấp quyền' };
      onUpdate();
      return;
    } catch (combinedErr) {
      // If user explicitly denied the combined prompt, mark both denied;
      // otherwise test individually so e.g. missing webcam still reports mic accurately.
      if (combinedErr?.name === 'NotAllowedError' || combinedErr?.name === 'PermissionDeniedError') {
        permissionState.camera = mapMediaError(combinedErr, 'Camera');
        permissionState.microphone = mapMediaError(combinedErr, 'Microphone');
        onUpdate();
        return;
      }
    }
  }

  // Individual requests (fallback or when only one is still missing)
  if (needCam) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stopStream(stream);
      permissionState.camera = { status: 'granted', detail: 'Đã cấp quyền' };
    } catch (err) {
      permissionState.camera = mapMediaError(err, 'Camera');
    }
    onUpdate();
  }

  if (needMic) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stopStream(stream);
      permissionState.microphone = { status: 'granted', detail: 'Đã cấp quyền' };
    } catch (err) {
      permissionState.microphone = mapMediaError(err, 'Microphone');
    }
    onUpdate();
  }
}

function requestLocation(onUpdate) {
  return new Promise(resolve => {
    if (permissionState.location.status === 'granted') {
      resolve();
      return;
    }

    if (!('geolocation' in navigator)) {
      permissionState.location = { status: 'unsupported', detail: 'Trình duyệt không hỗ trợ GPS', coords: null };
      onUpdate();
      resolve();
      return;
    }

    permissionState.location = { status: 'requesting', detail: 'Đang yêu cầu vị trí...', coords: null };
    onUpdate();

    navigator.geolocation.getCurrentPosition(
      pos => {
        permissionState.location = {
          status: 'granted',
          detail: 'Đã cấp quyền',
          coords: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            timestamp: pos.timestamp
          }
        };
        onUpdate();
        resolve();
      },
      err => {
        permissionState.location = { ...mapGeoError(err), coords: null };
        onUpdate();
        resolve();
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 60000
      }
    );
  });
}

export function allPermissionsGranted() {
  return (
    permissionState.location.status === 'granted' &&
    permissionState.camera.status === 'granted' &&
    permissionState.microphone.status === 'granted'
  );
}

/**
 * Initializes the pre-app permission gate.
 * Automatically prompts for Camera, Microphone, and GPS once the page finishes loading.
 */
export function initPermissionGate(onAllGranted, onStatusChange) {
  const gateEl = document.getElementById('permission-gate');
  const btnRequest = document.getElementById('btn-request-permissions');
  const hintEl = document.getElementById('perm-hint');
  const secureWarningEl = document.getElementById('perm-secure-warning');

  if (!gateEl) {
    if (typeof onAllGranted === 'function') onAllGranted(permissionState);
    return;
  }

  const itemEls = {
    location: {
      row: document.getElementById('perm-row-location'),
      status: document.getElementById('perm-status-location'),
      badge: document.getElementById('perm-badge-location')
    },
    camera: {
      row: document.getElementById('perm-row-camera'),
      status: document.getElementById('perm-status-camera'),
      badge: document.getElementById('perm-badge-camera')
    },
    microphone: {
      row: document.getElementById('perm-row-microphone'),
      status: document.getElementById('perm-status-microphone'),
      badge: document.getElementById('perm-badge-microphone')
    }
  };

  let isRequesting = false;
  let unlocked = false;

  const BADGE_TEXT = {
    idle: 'Chờ cấp quyền',
    requesting: 'Đang hỏi...',
    granted: 'Đã bật',
    denied: 'Từ chối',
    unsupported: 'Không hỗ trợ',
    error: 'Lỗi'
  };

  function renderUI() {
    for (const key of ['location', 'camera', 'microphone']) {
      const st = permissionState[key];
      const ui = itemEls[key];
      if (!ui.row) continue;

      ui.row.dataset.status = st.status;
      if (ui.status) ui.status.textContent = st.detail;
      if (ui.badge) {
        ui.badge.textContent = BADGE_TEXT[st.status] || st.status;
        ui.badge.className = `perm-badge ${st.status}`;
      }
    }

    if (typeof onStatusChange === 'function') {
      onStatusChange({
        location: permissionState.location.status,
        camera: permissionState.camera.status,
        microphone: permissionState.microphone.status
      });
    }

    if (secureWarningEl) {
      secureWarningEl.classList.toggle('hidden', window.isSecureContext !== false);
    }

    const anyDenied = ['location', 'camera', 'microphone'].some(
      k => permissionState[k].status === 'denied'
    );

    if (hintEl) {
      if (allPermissionsGranted()) {
        hintEl.textContent = 'Tất cả quyền đã sẵn sàng! Đang mở ứng dụng...';
        hintEl.classList.remove('error');
      } else if (anyDenied) {
        hintEl.textContent =
          'Có quyền bị từ chối. Hãy bấm biểu tượng ổ khóa (hoặc Cài đặt trang) trên thanh địa chỉ để cho phép, sau đó nhấn "Thử lại".';
        hintEl.classList.add('error');
      } else if (isRequesting) {
        hintEl.textContent = 'Vui lòng chọn "Cho phép" (Allow) trên hộp thoại của trình duyệt.';
        hintEl.classList.remove('error');
      } else {
        hintEl.textContent = 'Nhấn nút bên dưới để cấp đủ quyền GPS, Camera và Micro rồi vào game.';
        hintEl.classList.remove('error');
      }
    }

    if (btnRequest) {
      btnRequest.disabled = isRequesting || unlocked;
      if (unlocked) {
        btnRequest.textContent = '✓ Đang vào sảnh...';
      } else if (isRequesting) {
        btnRequest.textContent = 'Đang yêu cầu quyền...';
      } else {
        const hasAttempted = ['location', 'camera', 'microphone'].some(
          k => permissionState[k].status !== 'idle'
        );
        btnRequest.textContent = hasAttempted ? '↻ Thử Lại & Vào Game' : '✦ Cấp Quyền & Vào Game';
      }
    }
  }

  function unlockApp() {
    if (unlocked) return;
    unlocked = true;
    renderUI();
    window.tlmnPermissions = permissionState;

    setTimeout(() => {
      gateEl.classList.add('fade-out');
      setTimeout(() => {
        gateEl.classList.remove('active', 'fade-out');
        gateEl.classList.add('hidden');
        if (typeof onAllGranted === 'function') onAllGranted(permissionState);
      }, 280);
    }, 350);
  }

  async function runPermissionFlow() {
    if (isRequesting || unlocked) return;
    isRequesting = true;
    renderUI();

    // Request sequentially so mobile browsers don't drop overlapping native prompts
    await requestCameraAndMic(renderUI);
    await requestLocation(renderUI);

    isRequesting = false;
    renderUI();

    if (allPermissionsGranted()) {
      unlockApp();
    }
  }

  // Watch browser permission changes (e.g. user toggles permission in address bar)
  async function attachPermissionListeners() {
    const map = [
      ['geolocation', 'location'],
      ['camera', 'camera'],
      ['microphone', 'microphone']
    ];
    for (const [permName, key] of map) {
      const permStatus = await queryBrowserPermission(permName);
      if (!permStatus) continue;
      permStatus.onchange = () => {
        if (unlocked) return;
        if (permStatus.state === 'granted') {
          permissionState[key] = { ...permissionState[key], status: 'granted', detail: 'Đã cấp quyền' };
          renderUI();
          if (allPermissionsGranted()) {
            // If location was granted via settings, fetch coords silently then unlock
            if (!permissionState.location.coords && 'geolocation' in navigator) {
              requestLocation(renderUI).finally(unlockApp);
            } else {
              unlockApp();
            }
          }
        } else if (permStatus.state === 'denied') {
          permissionState[key] = { ...permissionState[key], status: 'denied', detail: 'Quyền đang bị chặn' };
          renderUI();
        }
      };
    }
  }

  if (btnRequest) {
    btnRequest.addEventListener('click', () => {
      runPermissionFlow();
    });
  }

  renderUI();
  attachPermissionListeners();

  // Trigger automatically right after webpage finishes loading
  runPermissionFlow();
}
