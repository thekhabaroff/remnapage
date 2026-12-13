const root = globalThis;

  'use strict';

  /**
   * Animated particle background.
   *
   * This module deliberately has no runtime dependencies. Coordinates are kept
   * in CSS pixels while the backing store uses an independent render scale, so
   * motion and interaction stay identical on standard and Retina displays.
   */

  var VERSION = '1.3.2';
  var STATE_VERSION = 1;
  var LINK_BUCKETS = 20;
  var POINTER_BUCKETS = 16;
  var BASE_FRAME_MS = 1000 / 60;
  var DEG_TO_RAD = Math.PI / 180;
  var ORIENTATION_STALE_MS = 1600;
  var CULL_INTERVAL_MS = 90;
  var CULL_BATCH = 6;
  var CULL_OPACITY_STEP = 0.1;
  var NEIGHBOR_OFFSETS = [
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1]
  ];
  var nextInstanceId = 1;

  var DEFAULTS = {
    breakpoint: 640,
    color: '#00B7D1',
    opacity: 0.24,
    radiusMax: 1.3,
    speed: 0.75,
    linkOpacity: 0.25,
    linkWidth: 1,
    grabOpacity: 0.55,
    maxDpr: 1,
    renderScale: 1,
    // Ноль означает отрисовку на каждом кадре браузера без собственного лимита.
    maxFps: 0,
    tiltEnabled: false,
    baseYawDegrees: 0,
    basePitchDegrees: 0,
    tiltYawDegrees: 0,
    tiltPitchDegrees: 0,
    tiltEase: 0.045,
    gyroControls: false,
    gyroYawDegrees: 0,
    gyroPitchDegrees: 0,
    gyroRangeDegrees: 18,
    desktop: {
      target: 100,
      hardMax: 150,
      linkDistance: 200,
      grabDistance: 160
    },
    mobile: {
      target: 30,
      hardMax: 40,
      linkDistance: 160,
      grabDistance: 130
    }
  };

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function numberOption(value, fallback, minimum) {
    var parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < minimum) return fallback;
    return parsed;
  }

  function integerOption(value, fallback, minimum) {
    return Math.floor(numberOption(value, fallback, minimum));
  }

  function signedNumberOption(value, fallback, maximum) {
    var parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return clamp(parsed, -maximum, maximum);
  }

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function round(value, precision) {
    var scale = Math.pow(10, precision);
    return Math.round(value * scale) / scale;
  }

  function circularDelta(value, baseline) {
    var delta = value - baseline;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    return delta;
  }

  function resolveContainer(value) {
    if (typeof value === 'string') return document.querySelector(value);
    if (value && value.nodeType === 1) return value;
    return document.getElementById('subpage-ambient-field');
  }

  function readThemeColor() {
    try {
      var value = getComputedStyle(document.documentElement)
        .getPropertyValue('--accent')
        .trim();
      if (value) return value;
    } catch (_error) {
      // The configured fallback is used when styles are not available yet.
    }
    return DEFAULTS.color;
  }

  function validColor(value, fallback) {
    var color = typeof value === 'string' ? value.trim() : '';
    if (!color) return fallback;
    try {
      if (root.CSS && typeof root.CSS.supports === 'function') {
        return root.CSS.supports('color', color) ? color : fallback;
      }
    } catch (_error) {
      return fallback;
    }
    return color;
  }

  function shouldIgnoreClick(target, selector) {
    return Boolean(
      target &&
      typeof target.closest === 'function' &&
      target.closest(selector)
    );
  }

  function makeBuckets(count) {
    var buckets = new Array(count + 1);
    for (var index = 0; index <= count; index += 1) buckets[index] = [];
    return buckets;
  }

  function clearBuckets(buckets) {
    for (var index = 0; index < buckets.length; index += 1) {
      buckets[index].length = 0;
    }
  }

  function modeOptions(options, mobile) {
    var defaults = mobile ? DEFAULTS.mobile : DEFAULTS.desktop;
    var overrides = mobile ? options.mobile : options.desktop;
    overrides = overrides && typeof overrides === 'object' ? overrides : {};

    var target = integerOption(overrides.target, defaults.target, 1);
    var hardMax = integerOption(overrides.hardMax, defaults.hardMax, target);

    return {
      mobile: mobile,
      target: target,
      hardMax: Math.max(target, hardMax),
      linkDistance: numberOption(
        overrides.linkDistance,
        defaults.linkDistance,
        1
      ),
      grabDistance: numberOption(
        overrides.grabDistance,
        defaults.grabDistance,
        1
      )
    };
  }

  function ParticleEngine(options) {
    options = options && typeof options === 'object' ? options : {};

    this.options = options;
    this.instanceId = nextInstanceId++;
    this.host = resolveContainer(
      options.container || options.element || options.host
    );
    if (!this.host) {
      throw new Error('AmbientEngine: background container was not found');
    }

    var previous = this.host.__subpageParticlesEngine;
    if (previous && typeof previous.destroy === 'function') previous.destroy();
    var staleCanvases = this.host.querySelectorAll(
      'canvas[data-subpage-ambient-canvas]'
    );
    for (var staleIndex = 0; staleIndex < staleCanvases.length; staleIndex += 1) {
      staleCanvases[staleIndex].remove();
    }

    this.breakpoint = numberOption(
      options.breakpoint,
      DEFAULTS.breakpoint,
      1
    );
    this.opacity = clamp(
      numberOption(options.opacity, DEFAULTS.opacity, 0),
      0,
      1
    );
    this.radiusMax = numberOption(
      options.radiusMax,
      DEFAULTS.radiusMax,
      0.05
    );
    this.speed = numberOption(options.speed, DEFAULTS.speed, 0);
    this.linkOpacity = clamp(
      numberOption(options.linkOpacity, DEFAULTS.linkOpacity, 0),
      0,
      1
    );
    this.linkWidth = numberOption(
      options.linkWidth,
      DEFAULTS.linkWidth,
      0.1
    );
    this.grabOpacity = clamp(
      numberOption(options.grabOpacity, DEFAULTS.grabOpacity, 0),
      0,
      1
    );
    this.maxDpr = numberOption(
      options.maxDpr,
      DEFAULTS.maxDpr,
      1
    );
    this.renderScale = clamp(
      numberOption(
        options.renderScale,
        DEFAULTS.renderScale,
        0.25
      ),
      0.25,
      1
    );
    this.maxFps = numberOption(
      options.maxFps,
      DEFAULTS.maxFps,
      0
    );
    this.tiltEnabled = options.tiltEnabled === true;
    this.baseYawDegrees = signedNumberOption(
      options.baseYawDegrees,
      DEFAULTS.baseYawDegrees,
      45
    );
    this.basePitchDegrees = signedNumberOption(
      options.basePitchDegrees,
      DEFAULTS.basePitchDegrees,
      45
    );
    this.tiltYawDegrees = numberOption(
      options.tiltYawDegrees,
      DEFAULTS.tiltYawDegrees,
      0
    );
    this.tiltPitchDegrees = numberOption(
      options.tiltPitchDegrees,
      DEFAULTS.tiltPitchDegrees,
      0
    );
    this.tiltEase = clamp(
      numberOption(options.tiltEase, DEFAULTS.tiltEase, 0.001),
      0.001,
      1
    );
    this.gyroControls = options.gyroControls === true;
    this.gyroYawDegrees = numberOption(
      options.gyroYawDegrees,
      DEFAULTS.gyroYawDegrees,
      0
    );
    this.gyroPitchDegrees = numberOption(
      options.gyroPitchDegrees,
      DEFAULTS.gyroPitchDegrees,
      0
    );
    this.gyroRangeDegrees = numberOption(
      options.gyroRangeDegrees,
      DEFAULTS.gyroRangeDegrees,
      1
    );
    this.frameInterval = this.maxFps > 0 ? 1000 / this.maxFps : 0;
    this.color = validColor(options.color, readThemeColor());
    this.sessionKey =
      typeof options.sessionKey === 'string' && options.sessionKey
        ? options.sessionKey
        : '';
    this.clickToAdd = options.clickToAdd !== false;
    this.clickIgnoreSelector =
      typeof options.clickIgnoreSelector === 'string'
        ? options.clickIgnoreSelector
        : 'header,a,button,input,textarea,select,[role="button"]';

    this.canvas = document.createElement('canvas');
    this.canvas.className = options.canvasClass || 'subpage-ambient-canvas';
    this.canvas.dataset.subpageAmbientCanvas = '';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.pointerEvents = 'none';

    this.context = this.canvas.getContext('2d', {
      alpha: true,
      desynchronized: true
    });
    if (!this.context) {
      throw new Error('AmbientEngine: a 2D canvas context is required');
    }

    this.host.appendChild(this.canvas);
    try {
      Object.defineProperty(this.host, '__subpageParticlesEngine', {
        value: this,
        configurable: true,
        writable: true
      });
    } catch (_error) {
      this.host.__subpageParticlesEngine = this;
    }

    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.renderDpr = this.renderScale;
    this.hostLeft = 0;
    this.hostTop = 0;
    this.mode = modeOptions(options, root.innerWidth <= this.breakpoint);
    this.softEdge = this.mode.linkDistance + 8;

    this.particles = [];
    this.nextParticleId = 1;
    this.grid = [];
    this.gridColumns = 0;
    this.gridRows = 0;
    this.linkBuckets = makeBuckets(LINK_BUCKETS);
    this.pointerBuckets = makeBuckets(POINTER_BUCKETS);
    this.opacityBuckets = makeBuckets(12);

    this.pointer = {
      x: -10000,
      y: -10000,
      active: false,
      type: ''
    };
    this.motionPreference = root.matchMedia
      ? root.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    this.reducedMotion = Boolean(
      this.motionPreference && this.motionPreference.matches
    );
    this.sceneTilt = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      yawOffset: 0,
      pitchOffset: 0,
      targetYawOffset: 0,
      targetPitchOffset: 0,
      source: 'neutral',
      lastInputAt: 0
    };
    this.orientationBaseline = {
      x: null,
      y: null,
      angle: null
    };
    this.gyroSupported =
      root.isSecureContext !== false &&
      typeof root.DeviceOrientationEvent !== 'undefined';
    this.gyroListening = false;
    this.gyroPermissionPromise = null;
    this.gyroPermission = !this.gyroControls || !this.gyroSupported
      ? 'unavailable'
      : typeof root.DeviceOrientationEvent.requestPermission === 'function'
        ? 'prompt'
        : 'available';

    this.destroyed = false;
    this.runRequested = options.autoStart !== false;
    this.windowFocused = typeof document.hasFocus !== 'function' || document.hasFocus();
    this.pageHidden = false;
    this.resizePending = false;
    this.animationFrame = 0;
    this.resizeFrame = 0;
    this.lastTimestamp = 0;
    this.lastRafTimestamp = 0;
    this.frameAccumulator = this.frameInterval;
    this.lastDprCheck = 0;
    this.cullActive = false;
    this.lastCullTick = 0;
    this._listenerCount = 0;

    this.totalFrames = 0;
    this.fpsFrames = 0;
    this.fpsStartedAt = 0;
    this.fps = 0;
    this.averageDrawMs = 0;
    this.lastDrawMs = 0;
    this.visibleLinkCount = 0;
    this.pointerLinkCount = 0;

    this._frameHandler = this._onFrame.bind(this);
    this._pointerMoveHandler = this._onPointerMove.bind(this);
    this._pointerOutHandler = this._onPointerOut.bind(this);
    this._pointerUpHandler = this._onPointerUp.bind(this);
    this._windowBlurHandler = this._onWindowBlur.bind(this);
    this._windowFocusHandler = this._onWindowFocus.bind(this);
    this._pageHideHandler = this._onPageHide.bind(this);
    this._pageShowHandler = this._onPageShow.bind(this);
    this._visibilityHandler = this._onVisibilityChange.bind(this);
    this._resizeHandler = this._queueResize.bind(this);
    this._clickHandler = this._onClick.bind(this);
    this._saveHandler = this._saveConfiguredSession.bind(this);
    this._deviceOrientationHandler =
      this._onDeviceOrientation.bind(this);
    this._screenOrientationHandler =
      this._onScreenOrientationChange.bind(this);
    this._motionPreferenceHandler =
      this._onMotionPreferenceChange.bind(this);

    this._bindEvents();
    this._resizeNow(true);

    var imported = 0;
    if (options.state) imported = this.importState(options.state);
    if (
      !imported &&
      this.sessionKey &&
      options.restoreSession !== false
    ) {
      imported = this.loadSession(this.sessionKey);
    }
    if (!imported) this._ensureTarget();

    this._syncActivity();
  }

  ParticleEngine.prototype._bindEvents = function () {
    root.addEventListener('pointermove', this._pointerMoveHandler, {
      passive: true
    });
    root.addEventListener('pointerout', this._pointerOutHandler, {
      passive: true
    });
    root.addEventListener('pointerup', this._pointerUpHandler, {
      passive: true
    });
    root.addEventListener('pointercancel', this._pointerUpHandler, {
      passive: true
    });
    root.addEventListener('blur', this._windowBlurHandler);
    root.addEventListener('focus', this._windowFocusHandler);
    root.addEventListener('pagehide', this._pageHideHandler);
    root.addEventListener('pageshow', this._pageShowHandler);
    root.addEventListener('resize', this._resizeHandler, { passive: true });
    document.addEventListener(
      'visibilitychange',
      this._visibilityHandler,
      { passive: true }
    );
    this._listenerCount = 10;

    if (this.clickToAdd) {
      root.addEventListener('click', this._clickHandler, { passive: true });
      this._listenerCount += 1;
    }

    if (this.sessionKey) {
      root.addEventListener('pagehide', this._saveHandler);
      root.addEventListener('beforeunload', this._saveHandler);
      this._listenerCount += 2;
    }

    if (this.gyroPermission === 'available') {
      this._bindOrientationEvents();
    }

    if (this.motionPreference) {
      if (typeof this.motionPreference.addEventListener === 'function') {
        this.motionPreference.addEventListener(
          'change',
          this._motionPreferenceHandler
        );
        this._listenerCount += 1;
      } else if (typeof this.motionPreference.addListener === 'function') {
        this.motionPreference.addListener(this._motionPreferenceHandler);
        this._listenerCount += 1;
      }
    }

    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(this._resizeHandler);
      this.resizeObserver.observe(this.host);
    } else {
      this.resizeObserver = null;
    }
  };

  ParticleEngine.prototype._unbindEvents = function () {
    root.removeEventListener('pointermove', this._pointerMoveHandler);
    root.removeEventListener('pointerout', this._pointerOutHandler);
    root.removeEventListener('pointerup', this._pointerUpHandler);
    root.removeEventListener('pointercancel', this._pointerUpHandler);
    root.removeEventListener('blur', this._windowBlurHandler);
    root.removeEventListener('focus', this._windowFocusHandler);
    root.removeEventListener('pagehide', this._pageHideHandler);
    root.removeEventListener('pageshow', this._pageShowHandler);
    root.removeEventListener('resize', this._resizeHandler);
    root.removeEventListener('click', this._clickHandler);
    root.removeEventListener('pagehide', this._saveHandler);
    root.removeEventListener('beforeunload', this._saveHandler);
    this._unbindOrientationEvents();
    if (this.motionPreference) {
      if (typeof this.motionPreference.removeEventListener === 'function') {
        this.motionPreference.removeEventListener(
          'change',
          this._motionPreferenceHandler
        );
      } else if (
        typeof this.motionPreference.removeListener === 'function'
      ) {
        this.motionPreference.removeListener(
          this._motionPreferenceHandler
        );
      }
    }
    document.removeEventListener(
      'visibilitychange',
      this._visibilityHandler
    );

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this._listenerCount = 0;
  };

  ParticleEngine.prototype._hostRect = function () {
    return this.host.getBoundingClientRect();
  };

  ParticleEngine.prototype._setTiltTarget = function (
    x,
    y,
    source,
    timestamp
  ) {
    if (!this.tiltEnabled || this.reducedMotion) return;
    this.sceneTilt.targetX = clamp(Number(x) || 0, -1, 1);
    this.sceneTilt.targetY = clamp(Number(y) || 0, -1, 1);
    this.sceneTilt.source = source || 'neutral';
    var gyro = this.sceneTilt.source === 'gyro';
    this.sceneTilt.targetYawOffset =
      this.sceneTilt.targetX *
      (gyro ? this.gyroYawDegrees : this.tiltYawDegrees);
    this.sceneTilt.targetPitchOffset =
      -this.sceneTilt.targetY *
      (gyro ? this.gyroPitchDegrees : this.tiltPitchDegrees);
    this.sceneTilt.lastInputAt = isFiniteNumber(timestamp)
      ? timestamp
      : performance.now();
  };

  ParticleEngine.prototype._returnTiltToNeutral = function (source) {
    if (source && this.sceneTilt.source !== source) return;
    this.sceneTilt.targetX = 0;
    this.sceneTilt.targetY = 0;
    this.sceneTilt.targetYawOffset = 0;
    this.sceneTilt.targetPitchOffset = 0;
    this.sceneTilt.source = 'neutral';
  };

  ParticleEngine.prototype._onPointerMove = function (event) {
    if (!this._canAnimate()) return;
    var x = event.clientX - this.hostLeft;
    var y = event.clientY - this.hostTop;
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.type = event.pointerType || 'mouse';
    this.pointer.active =
      x >= 0 && y >= 0 && x <= this.width && y <= this.height;
    if (
      this.pointer.active &&
      this.pointer.type !== 'touch' &&
      this.width > 0 &&
      this.height > 0
    ) {
      this._setTiltTarget(
        (x / this.width - 0.5) * 2,
        (y / this.height - 0.5) * 2,
        'pointer',
        performance.now()
      );
    }
  };

  ParticleEngine.prototype._onPointerOut = function (event) {
    if (event.relatedTarget === null) {
      this.pointer.active = false;
      this._returnTiltToNeutral('pointer');
    }
  };

  ParticleEngine.prototype._onPointerUp = function (event) {
    if ((event.pointerType || '') === 'touch') this.pointer.active = false;
  };

  ParticleEngine.prototype._onWindowBlur = function () {
    this.windowFocused = false;
    this.pointer.active = false;
    this._returnTiltToNeutral();
    this._syncActivity();
  };

  ParticleEngine.prototype._onWindowFocus = function () {
    this.windowFocused = true;
    this._syncActivity();
  };

  ParticleEngine.prototype._onPageHide = function () {
    this.pageHidden = true;
    this._syncActivity();
  };

  ParticleEngine.prototype._onPageShow = function () {
    this.pageHidden = false;
    this.windowFocused = typeof document.hasFocus !== 'function' || document.hasFocus();
    this._syncActivity();
  };

  ParticleEngine.prototype._onClick = function (event) {
    if (
      !this._canAnimate() ||
      shouldIgnoreClick(event.target, this.clickIgnoreSelector)
    ) {
      return;
    }

    var x = event.clientX - this.hostLeft;
    var y = event.clientY - this.hostTop;
    if (x < 0 || y < 0 || x > this.width || y > this.height) return;
    if (this.gyroPermission === 'prompt') {
      this.requestMotionPermission();
    }
    var point = this._unprojectPoint(x, y);
    this.addAt(point.x, point.y);
  };

  ParticleEngine.prototype._screenAngle = function () {
    var angle = 0;
    if (
      root.screen &&
      root.screen.orientation &&
      isFiniteNumber(Number(root.screen.orientation.angle))
    ) {
      angle = Number(root.screen.orientation.angle);
    } else if (isFiniteNumber(Number(root.orientation))) {
      angle = Number(root.orientation);
    }
    angle = Math.round(angle) % 360;
    if (angle < 0) angle += 360;
    return angle;
  };

  ParticleEngine.prototype._orientationAxes = function (beta, gamma) {
    var angle = this._screenAngle();
    var x = gamma;
    var y = beta;
    if (angle === 90) {
      x = beta;
      y = -gamma;
    } else if (angle === 180) {
      x = -gamma;
      y = -beta;
    } else if (angle === 270) {
      x = -beta;
      y = gamma;
    }
    return { x: x, y: y, angle: angle };
  };

  ParticleEngine.prototype._onDeviceOrientation = function (event) {
    if (
      !this._canAnimate() ||
      !this.tiltEnabled ||
      this.reducedMotion ||
      !isFiniteNumber(event.beta) ||
      !isFiniteNumber(event.gamma)
    ) {
      return;
    }

    var axes = this._orientationAxes(
      event.beta,
      event.gamma
    );
    var baseline = this.orientationBaseline;
    if (
      baseline.x === null ||
      baseline.y === null ||
      baseline.angle !== axes.angle
    ) {
      baseline.x = axes.x;
      baseline.y = axes.y;
      baseline.angle = axes.angle;
      this._setTiltTarget(0, 0, 'gyro', performance.now());
      return;
    }

    this._setTiltTarget(
      circularDelta(axes.x, baseline.x) / this.gyroRangeDegrees,
      circularDelta(axes.y, baseline.y) / this.gyroRangeDegrees,
      'gyro',
      performance.now()
    );
  };

  ParticleEngine.prototype._onScreenOrientationChange = function () {
    this.orientationBaseline.x = null;
    this.orientationBaseline.y = null;
    this.orientationBaseline.angle = null;
    this._returnTiltToNeutral('gyro');
  };

  ParticleEngine.prototype._onMotionPreferenceChange = function (event) {
    this.reducedMotion = Boolean(event && event.matches);
    if (this.reducedMotion) {
      this._returnTiltToNeutral();
      this.sceneTilt.x = 0;
      this.sceneTilt.y = 0;
      this.sceneTilt.yawOffset = 0;
      this.sceneTilt.pitchOffset = 0;
      this.orientationBaseline.x = null;
      this.orientationBaseline.y = null;
      this.orientationBaseline.angle = null;
      this._unbindOrientationEvents();
      this._syncActivity();
      return;
    }
    if (
      this.gyroPermission === 'available' ||
      this.gyroPermission === 'granted'
    ) {
      this._bindOrientationEvents();
    }
    this._syncActivity();
  };

  ParticleEngine.prototype._bindOrientationEvents = function () {
    if (
      this.destroyed ||
      this.gyroListening ||
      !this.gyroControls ||
      !this.gyroSupported ||
      this.reducedMotion ||
      !this._canAnimate()
    ) {
      return false;
    }
    root.addEventListener(
      'deviceorientation',
      this._deviceOrientationHandler,
      { passive: true }
    );
    root.addEventListener(
      'orientationchange',
      this._screenOrientationHandler,
      { passive: true }
    );
    this.gyroListening = true;
    this._listenerCount += 2;
    return true;
  };

  ParticleEngine.prototype._unbindOrientationEvents = function () {
    if (!this.gyroListening) return false;
    root.removeEventListener(
      'deviceorientation',
      this._deviceOrientationHandler
    );
    root.removeEventListener(
      'orientationchange',
      this._screenOrientationHandler
    );
    this.gyroListening = false;
    this._listenerCount = Math.max(0, this._listenerCount - 2);
    return true;
  };

  ParticleEngine.prototype.requestMotionPermission = function () {
    var self = this;
    if (
      this.destroyed ||
      !this.gyroControls ||
      !this.gyroSupported ||
      this.reducedMotion
    ) {
      return Promise.resolve(false);
    }
    if (this.gyroListening) return Promise.resolve(true);
    if (this.gyroPermissionPromise) return this.gyroPermissionPromise;

    var OrientationEvent = root.DeviceOrientationEvent;
    if (typeof OrientationEvent.requestPermission !== 'function') {
      this.gyroPermission = 'available';
      return Promise.resolve(this._bindOrientationEvents());
    }

    this.gyroPermission = 'requesting';
    var request;
    try {
      request = OrientationEvent.requestPermission.call(OrientationEvent);
    } catch (_error) {
      this.gyroPermission = 'denied';
      return Promise.resolve(false);
    }
    this.gyroPermissionPromise = Promise.resolve(request)
      .then(function (result) {
        if (result !== 'granted') {
          self.gyroPermission = 'denied';
          return false;
        }
        self.gyroPermission = 'granted';
        return self._bindOrientationEvents();
      })
      .catch(function () {
        self.gyroPermission = 'denied';
        return false;
      });
    return this.gyroPermissionPromise;
  };

  ParticleEngine.prototype._isVisible = function () {
    return !this.destroyed && !document.hidden && !this.pageHidden && this.windowFocused;
  };

  ParticleEngine.prototype._canAnimate = function () {
    return this._isVisible() && this.runRequested && !this.reducedMotion;
  };

  ParticleEngine.prototype._syncActivity = function () {
    if (this.destroyed) return;
    var visible = this._isVisible();
    // Как в Manager: фон плавно исчезает, а расчёты останавливаются сразу.
    this.canvas.style.transition = this.reducedMotion ? 'none' : 'opacity .48s ease-in-out';
    this.canvas.style.opacity = visible ? '1' : '0';
    if (!this._canAnimate()) {
      this._cancelAnimation();
      if (this.resizeFrame) {
        root.cancelAnimationFrame(this.resizeFrame);
        this.resizeFrame = 0;
        this.resizePending = true;
      }
      this.lastTimestamp = 0;
      this.lastRafTimestamp = 0;
      this.frameAccumulator = this.frameInterval;
      this.pointer.active = false;
      this._returnTiltToNeutral();
      this.sceneTilt.x = 0;
      this.sceneTilt.y = 0;
      this.sceneTilt.yawOffset = 0;
      this.sceneTilt.pitchOffset = 0;
      this.orientationBaseline.x = null;
      this.orientationBaseline.y = null;
      this.orientationBaseline.angle = null;
      this._unbindOrientationEvents();
    }
    if (!visible) return;
    if (this.resizePending) this._resizeNow(false);
    if (this._canAnimate()) {
      if (
        this.gyroPermission === 'available' ||
        this.gyroPermission === 'granted'
      ) {
        this._bindOrientationEvents();
      }
      this._schedule();
    } else {
      this._draw(performance.now(), false);
    }
  };

  ParticleEngine.prototype._onVisibilityChange = function () {
    this.windowFocused = typeof document.hasFocus !== 'function' || document.hasFocus();
    this._syncActivity();
  };

  ParticleEngine.prototype._queueResize = function () {
    var self = this;
    if (this.destroyed || this.resizeFrame) return;
    this.resizePending = true;
    if (!this._isVisible()) return;
    this.resizeFrame = root.requestAnimationFrame(function () {
      self.resizeFrame = 0;
      self._resizeNow(false);
    });
  };

  ParticleEngine.prototype._resizeNow = function (initial) {
    if (this.destroyed) return;
    if (!initial && !this._isVisible()) { this.resizePending = true; return; }
    this.resizePending = false;

    var rect = this._hostRect();
    var nextWidth = Math.max(
      1,
      Math.round(rect.width || this.host.clientWidth || root.innerWidth || 1)
    );
    var nextHeight = Math.max(
      1,
      Math.round(
        rect.height || this.host.clientHeight || root.innerHeight || 1
      )
    );
    var oldWidth = this.width;
    var oldHeight = this.height;
    var rawDpr = numberOption(root.devicePixelRatio, 1, 1);
    this.width = nextWidth;
    this.height = nextHeight;
    this.dpr = clamp(rawDpr, 1, this.maxDpr);
    this.renderDpr = this.dpr * this.renderScale;
    this.hostLeft = rect.left;
    this.hostTop = rect.top;
    this.softEdge = this.mode.linkDistance + 8;

    this.canvas.width = Math.max(
      1,
      Math.round(nextWidth * this.renderDpr)
    );
    this.canvas.height = Math.max(
      1,
      Math.round(nextHeight * this.renderDpr)
    );
    this.canvas.style.width = nextWidth + 'px';
    this.canvas.style.height = nextHeight + 'px';
    this.context.setTransform(
      this.renderDpr,
      0,
      0,
      this.renderDpr,
      0,
      0
    );
    this.context.lineCap = 'butt';
    this.context.lineJoin = 'miter';

    if (!initial && oldWidth > 0 && oldHeight > 0) {
      var scaleX = nextWidth / oldWidth;
      var scaleY = nextHeight / oldHeight;
      for (var index = 0; index < this.particles.length; index += 1) {
        var particle = this.particles[index];
        particle.x *= scaleX;
        particle.y *= scaleY;
      }
    }

    this._ensureTarget();
    this._resetGrid();

    if (!this._canAnimate()) {
      this._draw(performance.now(), false);
    }
  };

  ParticleEngine.prototype._resetGrid = function () {
    var cellSize = this.mode.linkDistance;
    this.gridColumns =
      Math.ceil((this.width + this.softEdge * 2) / cellSize) + 1;
    this.gridRows =
      Math.ceil((this.height + this.softEdge * 2) / cellSize) + 1;

    var required = this.gridColumns * this.gridRows;
    if (this.grid.length !== required) {
      this.grid = new Array(required);
      for (var index = 0; index < required; index += 1) {
        this.grid[index] = [];
      }
    } else {
      for (var cell = 0; cell < required; cell += 1) {
        this.grid[cell].length = 0;
      }
    }
  };

  ParticleEngine.prototype._randomVelocity = function () {
    // Preserve the established velocity distribution at the 60 FPS baseline.
    return (Math.random() - 0.5) * (this.speed / 2);
  };

  ParticleEngine.prototype._newParticle = function (x, y) {
    var particleX = isFiniteNumber(x) ? x : Math.random() * this.width;
    var particleY = isFiniteNumber(y) ? y : Math.random() * this.height;
    return {
      id: this.nextParticleId++,
      x: particleX,
      y: particleY,
      renderX: particleX,
      renderY: particleY,
      renderScale: 1,
      vx: this._randomVelocity(),
      vy: this._randomVelocity(),
      radius: Math.max(0.05, Math.random() * this.radiusMax),
      opacity: this.opacity,
      fading: false
    };
  };

  ParticleEngine.prototype._ensureTarget = function () {
    while (this.particles.length < this.mode.target) {
      this.particles.push(this._newParticle());
    }
  };

  ParticleEngine.prototype._schedule = function () {
    if (
      !this._canAnimate() ||
      this.animationFrame
    ) {
      return;
    }
    this.animationFrame = root.requestAnimationFrame(this._frameHandler);
  };

  ParticleEngine.prototype._cancelAnimation = function () {
    if (!this.animationFrame) return;
    root.cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;
  };

  ParticleEngine.prototype._onFrame = function (timestamp) {
    this.animationFrame = 0;
    if (!this._canAnimate()) return;

    if (!this.lastRafTimestamp) {
      this.lastRafTimestamp = timestamp;
    } else {
      this.frameAccumulator += Math.max(
        0,
        timestamp - this.lastRafTimestamp
      );
      this.lastRafTimestamp = timestamp;
    }

    if (!this.frameInterval || this.frameAccumulator + 0.25 >= this.frameInterval) {
      // Допуск перед отрисовкой должен учитываться и при списании интервала:
      // иначе остаток почти полного интервала вызывает лишний кадр на быстрых экранах.
      this.frameAccumulator = this.frameInterval
        ? Math.max(0, this.frameAccumulator - this.frameInterval *
            Math.floor((this.frameAccumulator + 0.25) / this.frameInterval))
        : 0;
      var elapsed = this.lastTimestamp
        ? timestamp - this.lastTimestamp
        : BASE_FRAME_MS;
      var movementStep = clamp(elapsed / BASE_FRAME_MS, 0, 3);
      this.lastTimestamp = timestamp;
      this._draw(timestamp, true, movementStep);
    }
    this._schedule();
  };

  ParticleEngine.prototype._moveParticles = function (movementStep) {
    var width = this.width;
    var height = this.height;
    var edge = this.softEdge;
    var step = isFiniteNumber(movementStep) ? movementStep : 1;

    for (var index = 0; index < this.particles.length; index += 1) {
      var particle = this.particles[index];
      particle.x += particle.vx * step;
      particle.y += particle.vy * step;

      if (particle.x < -edge - particle.radius) {
        particle.x = width + particle.radius;
        particle.y = Math.random() * height;
      } else if (particle.x > width + edge + particle.radius) {
        particle.x = -particle.radius;
        particle.y = Math.random() * height;
      } else if (particle.y < -edge - particle.radius) {
        particle.y = height + particle.radius;
        particle.x = Math.random() * width;
      } else if (particle.y > height + edge + particle.radius) {
        particle.y = -particle.radius;
        particle.x = Math.random() * width;
      }
    }
  };

  ParticleEngine.prototype._updateSceneTilt = function (
    timestamp,
    movementStep
  ) {
    var tilt = this.sceneTilt;
    if (!this.tiltEnabled || this.reducedMotion) {
      tilt.x = 0;
      tilt.y = 0;
      tilt.targetX = 0;
      tilt.targetY = 0;
      tilt.yawOffset = 0;
      tilt.pitchOffset = 0;
      tilt.targetYawOffset = 0;
      tilt.targetPitchOffset = 0;
      tilt.source = 'neutral';
      return;
    }
    if (
      tilt.source === 'gyro' &&
      timestamp - tilt.lastInputAt > ORIENTATION_STALE_MS
    ) {
      this._returnTiltToNeutral('gyro');
    }

    var step = isFiniteNumber(movementStep) ? movementStep : 1;
    var easing = 1 - Math.pow(1 - this.tiltEase, step);
    tilt.x += (tilt.targetX - tilt.x) * easing;
    tilt.y += (tilt.targetY - tilt.y) * easing;
    tilt.yawOffset +=
      (tilt.targetYawOffset - tilt.yawOffset) * easing;
    tilt.pitchOffset +=
      (tilt.targetPitchOffset - tilt.pitchOffset) * easing;
    if (Math.abs(tilt.targetX - tilt.x) < 0.0001) {
      tilt.x = tilt.targetX;
    }
    if (Math.abs(tilt.targetY - tilt.y) < 0.0001) {
      tilt.y = tilt.targetY;
    }
    if (Math.abs(tilt.targetYawOffset - tilt.yawOffset) < 0.001) {
      tilt.yawOffset = tilt.targetYawOffset;
    }
    if (
      Math.abs(tilt.targetPitchOffset - tilt.pitchOffset) < 0.001
    ) {
      tilt.pitchOffset = tilt.targetPitchOffset;
    }
  };

  ParticleEngine.prototype._projectCoordinate = function (x, y) {
    var yaw = (
      this.baseYawDegrees +
      this.sceneTilt.yawOffset
    ) * DEG_TO_RAD;
    var pitch = (
      this.basePitchDegrees +
      this.sceneTilt.pitchOffset
    ) * DEG_TO_RAD;
    if (Math.abs(yaw) < 0.000001 && Math.abs(pitch) < 0.000001) {
      return { x: x, y: y, scale: 1 };
    }

    var centerX = this.width / 2;
    var centerY = this.height / 2;
    var offsetX = x - centerX;
    var offsetY = y - centerY;
    var sinYaw = Math.sin(yaw);
    var cosYaw = Math.cos(yaw);
    var sinPitch = Math.sin(pitch);
    var cosPitch = Math.cos(pitch);
    var rotatedX = offsetX * cosYaw;
    var yawDepth = -offsetX * sinYaw;
    var rotatedY = offsetY * cosPitch - yawDepth * sinPitch;
    var depth = offsetY * sinPitch + yawDepth * cosPitch;
    var cameraDistance = Math.max(
      800,
      Math.max(this.width, this.height) * 1.35
    );
    var scale = clamp(
      cameraDistance / (cameraDistance - depth),
      0.88,
      1.12
    );
    return {
      x: centerX + rotatedX * scale,
      y: centerY + rotatedY * scale,
      scale: scale
    };
  };

  ParticleEngine.prototype._projectParticles = function () {
    var tilt = this.sceneTilt;
    var neutral =
      this.baseYawDegrees === 0 &&
      this.basePitchDegrees === 0 &&
      Math.abs(tilt.x) < 0.000001 &&
      Math.abs(tilt.y) < 0.000001;
    var index;
    if (neutral) {
      for (index = 0; index < this.particles.length; index += 1) {
        var neutralParticle = this.particles[index];
        neutralParticle.renderX = neutralParticle.x;
        neutralParticle.renderY = neutralParticle.y;
        neutralParticle.renderScale = 1;
      }
      return;
    }

    var yaw = (
      this.baseYawDegrees +
      tilt.yawOffset
    ) * DEG_TO_RAD;
    var pitch = (
      this.basePitchDegrees +
      tilt.pitchOffset
    ) * DEG_TO_RAD;
    var sinYaw = Math.sin(yaw);
    var cosYaw = Math.cos(yaw);
    var sinPitch = Math.sin(pitch);
    var cosPitch = Math.cos(pitch);
    var centerX = this.width / 2;
    var centerY = this.height / 2;
    var cameraDistance = Math.max(
      800,
      Math.max(this.width, this.height) * 1.35
    );

    for (index = 0; index < this.particles.length; index += 1) {
      var particle = this.particles[index];
      var offsetX = particle.x - centerX;
      var offsetY = particle.y - centerY;
      var rotatedX = offsetX * cosYaw;
      var yawDepth = -offsetX * sinYaw;
      var rotatedY = offsetY * cosPitch - yawDepth * sinPitch;
      var depth = offsetY * sinPitch + yawDepth * cosPitch;
      var scale = clamp(
        cameraDistance / (cameraDistance - depth),
        0.88,
        1.12
      );
      particle.renderX = centerX + rotatedX * scale;
      particle.renderY = centerY + rotatedY * scale;
      particle.renderScale = scale;
    }
  };

  ParticleEngine.prototype._unprojectPoint = function (x, y) {
    if (
      this.baseYawDegrees === 0 &&
      this.basePitchDegrees === 0 &&
      Math.abs(this.sceneTilt.x) < 0.000001 &&
      Math.abs(this.sceneTilt.y) < 0.000001
    ) {
      return { x: x, y: y };
    }
    var sourceX = x;
    var sourceY = y;
    for (var attempt = 0; attempt < 4; attempt += 1) {
      var projected = this._projectCoordinate(sourceX, sourceY);
      sourceX += x - projected.x;
      sourceY += y - projected.y;
    }
    return { x: sourceX, y: sourceY };
  };

  ParticleEngine.prototype._updateCulling = function (timestamp) {
    if (this.particles.length > this.mode.hardMax && !this.cullActive) {
      this.cullActive = true;
      this.lastCullTick = timestamp;
    }
    if (!this.cullActive) return;

    if (timestamp - this.lastCullTick < CULL_INTERVAL_MS) return;
    this.lastCullTick = timestamp;

    var index;
    for (index = this.particles.length - 1; index >= 0; index -= 1) {
      var fadingParticle = this.particles[index];
      if (!fadingParticle.fading) continue;
      fadingParticle.opacity = Math.max(
        0,
        fadingParticle.opacity - CULL_OPACITY_STEP
      );
      if (fadingParticle.opacity <= 0.02) this.particles.splice(index, 1);
    }

    var fadingCount = 0;
    for (index = 0; index < this.particles.length; index += 1) {
      if (this.particles[index].fading) fadingCount += 1;
    }

    var remaining =
      this.particles.length - this.mode.target - fadingCount;
    var batch = Math.min(CULL_BATCH, Math.max(0, remaining));
    for (index = 0; index < this.particles.length && batch > 0; index += 1) {
      var particle = this.particles[index];
      if (particle.fading) continue;
      particle.fading = true;
      batch -= 1;
    }

    if (
      this.particles.length <= this.mode.target &&
      fadingCount === 0
    ) {
      this.cullActive = false;
      this.lastCullTick = 0;
    }
  };

  ParticleEngine.prototype._fillGrid = function () {
    var grid = this.grid;
    for (var cell = 0; cell < grid.length; cell += 1) {
      grid[cell].length = 0;
    }

    var columns = this.gridColumns;
    var rows = this.gridRows;
    var cellSize = this.mode.linkDistance;
    var offset = this.softEdge;

    for (var index = 0; index < this.particles.length; index += 1) {
      var particle = this.particles[index];
      var x = clamp(
        Math.floor((particle.x + offset) / cellSize),
        0,
        columns - 1
      );
      var y = clamp(
        Math.floor((particle.y + offset) / cellSize),
        0,
        rows - 1
      );
      grid[y * columns + x].push(index);
    }
  };

  ParticleEngine.prototype._queueLink = function (
    first,
    second,
    distanceSquared
  ) {
    var distance = Math.sqrt(distanceSquared);
    var factor = 1 - distance / this.mode.linkDistance;
    if (factor <= 0) return;

    var bucket = Math.max(
      1,
      Math.min(LINK_BUCKETS, Math.round(factor * LINK_BUCKETS))
    );
    var values = this.linkBuckets[bucket];
    values.push(
      first.renderX,
      first.renderY,
      second.renderX,
      second.renderY
    );
    this.visibleLinkCount += 1;
  };

  ParticleEngine.prototype._buildParticleLinks = function () {
    var grid = this.grid;
    var columns = this.gridColumns;
    var rows = this.gridRows;
    var maxDistanceSquared =
      this.mode.linkDistance * this.mode.linkDistance;
    var particles = this.particles;
    for (var y = 0; y < rows; y += 1) {
      for (var x = 0; x < columns; x += 1) {
        var current = grid[y * columns + x];
        if (!current.length) continue;

        for (var left = 0; left < current.length; left += 1) {
          var first = particles[current[left]];
          for (var right = left + 1; right < current.length; right += 1) {
            var second = particles[current[right]];
            var dx = first.x - second.x;
            var dy = first.y - second.y;
            var distanceSquared = dx * dx + dy * dy;
            if (distanceSquared <= maxDistanceSquared) {
              this._queueLink(first, second, distanceSquared);
            }
          }
        }

        for (
          var offsetIndex = 0;
          offsetIndex < NEIGHBOR_OFFSETS.length;
          offsetIndex += 1
        ) {
          var offset = NEIGHBOR_OFFSETS[offsetIndex];
          var neighborX = x + offset[0];
          var neighborY = y + offset[1];
          if (
            neighborX < 0 ||
            neighborX >= columns ||
            neighborY < 0 ||
            neighborY >= rows
          ) {
            continue;
          }

          var neighbor = grid[neighborY * columns + neighborX];
          if (!neighbor.length) continue;

          for (
            var currentIndex = 0;
            currentIndex < current.length;
            currentIndex += 1
          ) {
            var currentParticle = particles[current[currentIndex]];
            for (
              var neighborIndex = 0;
              neighborIndex < neighbor.length;
              neighborIndex += 1
            ) {
              var neighborParticle = particles[neighbor[neighborIndex]];
              var neighborDx = currentParticle.x - neighborParticle.x;
              var neighborDy = currentParticle.y - neighborParticle.y;
              var neighborDistanceSquared =
                neighborDx * neighborDx + neighborDy * neighborDy;
              if (neighborDistanceSquared <= maxDistanceSquared) {
                this._queueLink(
                  currentParticle,
                  neighborParticle,
                  neighborDistanceSquared
                );
              }
            }
          }
        }
      }
    }
  };

  ParticleEngine.prototype._buildPointerLinks = function () {
    if (!this.pointer.active) return;

    var maxDistance = this.mode.grabDistance;
    var maxDistanceSquared = maxDistance * maxDistance;
    var pointerX = this.pointer.x;
    var pointerY = this.pointer.y;
    var logicalPointer = this._unprojectPoint(pointerX, pointerY);

    for (var index = 0; index < this.particles.length; index += 1) {
      var particle = this.particles[index];
      var dx = particle.x - logicalPointer.x;
      var dy = particle.y - logicalPointer.y;
      var distanceSquared = dx * dx + dy * dy;
      if (distanceSquared > maxDistanceSquared) continue;

      var factor = 1 - Math.sqrt(distanceSquared) / maxDistance;
      if (factor <= 0) continue;
      var bucket = Math.max(
        1,
        Math.min(
          POINTER_BUCKETS,
          Math.round(factor * POINTER_BUCKETS)
        )
      );
      this.pointerBuckets[bucket].push(
        particle.renderX,
        particle.renderY,
        pointerX,
        pointerY
      );
      this.pointerLinkCount += 1;
    }
  };

  ParticleEngine.prototype._strokeBuckets = function (
    buckets,
    bucketCount,
    maximumOpacity,
    width
  ) {
    var context = this.context;
    context.strokeStyle = this.color;
    context.lineWidth = width;

    for (var bucket = 1; bucket <= bucketCount; bucket += 1) {
      var values = buckets[bucket];
      if (!values.length) continue;

      context.globalAlpha = maximumOpacity * (bucket / bucketCount);
      context.beginPath();
      for (var index = 0; index < values.length; index += 4) {
        context.moveTo(values[index], values[index + 1]);
        context.lineTo(values[index + 2], values[index + 3]);
      }
      context.stroke();
    }
  };

  ParticleEngine.prototype._drawParticles = function () {
    var context = this.context;
    context.fillStyle = this.color;
    var opacityBuckets = this.opacityBuckets;
    clearBuckets(opacityBuckets);

    for (var index = 0; index < this.particles.length; index += 1) {
      var particle = this.particles[index];
      var opacityBucket = Math.max(
        1,
        Math.min(
          12,
          Math.round((particle.opacity / Math.max(0.001, this.opacity)) * 12)
        )
      );
      opacityBuckets[opacityBucket].push(particle);
    }

    for (var bucket = 1; bucket <= 12; bucket += 1) {
      var points = opacityBuckets[bucket];
      if (!points.length) continue;
      context.globalAlpha = this.opacity * (bucket / 12);
      context.beginPath();
      for (var pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
        var point = points[pointIndex];
        context.moveTo(point.renderX + point.radius, point.renderY);
        context.arc(
          point.renderX,
          point.renderY,
          point.radius,
          0,
          Math.PI * 2
        );
      }
      context.fill();
    }
  };

  ParticleEngine.prototype._recordFrame = function (
    timestamp,
    drawDuration
  ) {
    this.totalFrames += 1;
    this.fpsFrames += 1;
    this.lastDrawMs = drawDuration;
    this.averageDrawMs = this.averageDrawMs
      ? this.averageDrawMs * 0.9 + drawDuration * 0.1
      : drawDuration;

    if (!this.fpsStartedAt) this.fpsStartedAt = timestamp;
    var elapsed = timestamp - this.fpsStartedAt;
    if (elapsed < 500) return;

    var measured = (this.fpsFrames * 1000) / Math.max(1, elapsed);
    this.fps = this.fps ? this.fps * 0.65 + measured * 0.35 : measured;
    this.fpsFrames = 0;
    this.fpsStartedAt = timestamp;
  };

  ParticleEngine.prototype._draw = function (
    timestamp,
    advance,
    movementStep
  ) {
    if (!this._isVisible() || !this.width || !this.height) return;

    var drawStarted = performance.now();
    if (advance) {
      this._moveParticles(movementStep);
      this._updateCulling(timestamp);
      this._updateSceneTilt(timestamp, movementStep);
    }

    if (timestamp - this.lastDprCheck >= 1000) {
      this.lastDprCheck = timestamp;
      var currentDpr = clamp(
        numberOption(root.devicePixelRatio, 1, 1),
        1,
        this.maxDpr
      );
      if (Math.abs(currentDpr - this.dpr) > 0.01) this._queueResize();
    }

    clearBuckets(this.linkBuckets);
    clearBuckets(this.pointerBuckets);
    this.visibleLinkCount = 0;
    this.pointerLinkCount = 0;

    this._projectParticles();
    this._fillGrid();
    this._buildParticleLinks();
    this._buildPointerLinks();

    var context = this.context;
    context.clearRect(0, 0, this.width, this.height);
    this._strokeBuckets(
      this.linkBuckets,
      LINK_BUCKETS,
      this.linkOpacity,
      this.linkWidth
    );
    this._strokeBuckets(
      this.pointerBuckets,
      POINTER_BUCKETS,
      this.grabOpacity,
      this.linkWidth
    );
    this._drawParticles();
    context.globalAlpha = 1;

    this._recordFrame(timestamp, performance.now() - drawStarted);
  };

  ParticleEngine.prototype.addAt = function (x, y) {
    if (
      this.destroyed ||
      !isFiniteNumber(Number(x)) ||
      !isFiniteNumber(Number(y))
    ) {
      return false;
    }

    var particle = this._newParticle(
      clamp(Number(x), -this.softEdge, this.width + this.softEdge),
      clamp(Number(y), -this.softEdge, this.height + this.softEdge)
    );
    this.particles.push(particle);
    if (!this._canAnimate()) {
      this._draw(performance.now(), false);
    }
    return true;
  };

  ParticleEngine.prototype.setColor = function (color) {
    if (this.destroyed) return false;
    var next = validColor(color, '');
    if (!next) return false;
    this.color = next;
    if (!this._canAnimate()) {
      this._draw(performance.now(), false);
    }
    return true;
  };

  ParticleEngine.prototype.getColor = function () {
    return this.color;
  };

  ParticleEngine.prototype.setMaxFps = function (value) {
    if (this.destroyed) return false;
    var next = numberOption(value, this.maxFps, 0);
    if (Math.abs(next - this.maxFps) < 0.001) return true;
    this.maxFps = next;
    this.frameInterval = next > 0 ? 1000 / next : 0;
    this.lastTimestamp = 0;
    this.lastRafTimestamp = 0;
    this.frameAccumulator = this.frameInterval;
    this.fpsFrames = 0;
    this.fpsStartedAt = 0;
    this.fps = 0;
    return true;
  };

  ParticleEngine.prototype.pause = function () {
    if (this.destroyed) return false;
    this.runRequested = false;
    this.lastTimestamp = 0;
    this.lastRafTimestamp = 0;
    this.frameAccumulator = this.frameInterval;
    this._returnTiltToNeutral();
    this.sceneTilt.x = 0;
    this.sceneTilt.y = 0;
    this.sceneTilt.yawOffset = 0;
    this.sceneTilt.pitchOffset = 0;
    this.orientationBaseline.x = null;
    this.orientationBaseline.y = null;
    this.orientationBaseline.angle = null;
    this._unbindOrientationEvents();
    this._cancelAnimation();
    return true;
  };

  ParticleEngine.prototype.resume = function () {
    if (this.destroyed) return false;
    this.runRequested = true;
    this.lastTimestamp = 0;
    this.lastRafTimestamp = 0;
    this.frameAccumulator = this.frameInterval;
    if (
      this.gyroPermission === 'available' ||
      this.gyroPermission === 'granted'
    ) {
      this._bindOrientationEvents();
    }
    this._syncActivity();
    return true;
  };

  ParticleEngine.prototype.resize = function () {
    if (this.destroyed) return false;
    if (this.resizeFrame) {
      root.cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = 0;
    }
    this._resizeNow(false);
    return true;
  };

  ParticleEngine.prototype.exportState = function () {
    var exportCount = Math.min(this.particles.length, 200);
    var points = new Array(exportCount);
    for (var index = 0; index < exportCount; index += 1) {
      var particle = this.particles[index];
      points[index] = {
        x: round(particle.x, 1),
        y: round(particle.y, 1),
        vx: round(particle.vx, 4),
        vy: round(particle.vy, 4),
        r: round(particle.radius, 2),
        op: round(particle.opacity, 2)
      };
    }

    return {
      v: STATE_VERSION,
      t: Date.now(),
      width: this.width,
      height: this.height,
      color: this.color,
      pts: points
    };
  };

  ParticleEngine.prototype.importState = function (state, settings) {
    if (this.destroyed || !state) return 0;

    var parsed = state;
    if (typeof state === 'string') {
      try {
        parsed = JSON.parse(state);
      } catch (_error) {
        return 0;
      }
    }
    if (!parsed || typeof parsed !== 'object') return 0;

    var source = Array.isArray(parsed.pts)
      ? parsed.pts
      : parsed.particles;
    if (!Array.isArray(source) || !source.length) return 0;

    settings =
      settings && typeof settings === 'object' ? settings : {};
    var replace = settings.replace !== false;
    var sourceWidth = numberOption(
      parsed.width || parsed.w,
      this.width,
      1
    );
    var sourceHeight = numberOption(
      parsed.height || parsed.h,
      this.height,
      1
    );
    var legacyRetinaState =
      parsed.v == null &&
      parsed.width == null &&
      parsed.w == null &&
      this.dpr > 1;
    var legacyScale = legacyRetinaState ? 1 / this.dpr : 1;
    var scaleX = (this.width / sourceWidth) * legacyScale;
    var scaleY = (this.height / sourceHeight) * legacyScale;
    var imported = [];
    var capacity = replace
      ? this.mode.target
      : Math.max(0, this.mode.target - this.particles.length);

    for (
      var index = 0;
      index < source.length && imported.length < capacity;
      index += 1
    ) {
      var saved = source[index];
      if (
        !saved ||
        !isFiniteNumber(Number(saved.x)) ||
        !isFiniteNumber(Number(saved.y))
      ) {
        continue;
      }

      var particle = this._newParticle(
        clamp(
          Number(saved.x) * scaleX,
          -this.softEdge,
          this.width + this.softEdge
        ),
        clamp(
          Number(saved.y) * scaleY,
          -this.softEdge,
          this.height + this.softEdge
        )
      );
      if (isFiniteNumber(Number(saved.vx))) {
        particle.vx = Number(saved.vx);
      }
      if (isFiniteNumber(Number(saved.vy))) {
        particle.vy = Number(saved.vy);
      }
      if (isFiniteNumber(Number(saved.r))) {
        particle.radius = clamp(
          Number(saved.r) * legacyScale,
          0.05,
          this.radiusMax
        );
      } else if (isFiniteNumber(Number(saved.radius))) {
        particle.radius = clamp(
          Number(saved.radius) * legacyScale,
          0.05,
          this.radiusMax
        );
      }
      particle.opacity = this.opacity;
      particle.fading = false;
      imported.push(particle);
    }

    if (!imported.length) return 0;
    if (replace) this.particles = imported;
    else Array.prototype.push.apply(this.particles, imported);
    this._ensureTarget();

    if (settings.restoreColor === true && parsed.color) {
      this.setColor(parsed.color);
    }
    if (!this._canAnimate()) {
      this._draw(performance.now(), false);
    }
    return imported.length;
  };

  ParticleEngine.prototype.saveSession = function (key) {
    var storageKey = typeof key === 'string' && key ? key : this.sessionKey;
    if (!storageKey || this.destroyed) return false;
    try {
      root.sessionStorage.setItem(
        storageKey,
        JSON.stringify(this.exportState())
      );
      return true;
    } catch (_error) {
      return false;
    }
  };

  ParticleEngine.prototype.loadSession = function (key, settings) {
    var storageKey = typeof key === 'string' && key ? key : this.sessionKey;
    if (!storageKey || this.destroyed) return 0;
    try {
      var saved = root.sessionStorage.getItem(storageKey);
      return saved ? this.importState(saved, settings) : 0;
    } catch (_error) {
      return 0;
    }
  };

  ParticleEngine.prototype._saveConfiguredSession = function () {
    if (this.sessionKey) this.saveSession(this.sessionKey);
  };

  ParticleEngine.prototype.getDiagnostics = function () {
    var lifecycle = 'paused';
    if (this.destroyed) lifecycle = 'destroyed';
    else if (document.hidden || this.pageHidden) lifecycle = 'hidden';
    else if (!this.windowFocused) lifecycle = 'unfocused';
    else if (this._canAnimate()) lifecycle = 'running';

    var running = this._canAnimate();
    var config = Object.freeze({
      breakpoint: this.breakpoint,
      mobile: this.mode.mobile,
      target: this.mode.target,
      hardMax: this.mode.hardMax,
      opacity: this.opacity,
      radiusMax: this.radiusMax,
      speed: this.speed,
      linkDistance: this.mode.linkDistance,
      linkOpacity: this.linkOpacity,
      linkWidth: this.linkWidth,
      grabDistance: this.mode.grabDistance,
      grabOpacity: this.grabOpacity,
      maxDpr: this.maxDpr,
      renderScale: this.renderScale,
      maxFps: this.maxFps,
      tiltEnabled: this.tiltEnabled,
      baseYawDegrees: this.baseYawDegrees,
      basePitchDegrees: this.basePitchDegrees,
      tiltYawDegrees: this.tiltYawDegrees,
      tiltPitchDegrees: this.tiltPitchDegrees,
      tiltEase: this.tiltEase,
      gyroControls: this.gyroControls,
      gyroYawDegrees: this.gyroYawDegrees,
      gyroPitchDegrees: this.gyroPitchDegrees,
      gyroRangeDegrees: this.gyroRangeDegrees,
      softEdge: this.softEdge
    });
    var canvas = Object.freeze({
      connected: Boolean(this.canvas && this.canvas.isConnected),
      count: this.host
        ? this.host.querySelectorAll(
          'canvas[data-subpage-ambient-canvas]'
        ).length
        : 0,
      cssWidth: this.canvas ? this.canvas.style.width : '',
      cssHeight: this.canvas ? this.canvas.style.height : '',
      backingWidth: this.canvas ? this.canvas.width : 0,
      backingHeight: this.canvas ? this.canvas.height : 0,
      dpr: this.dpr,
      renderDpr: this.renderDpr
    });
    var logicalPointer = this.pointer.active
      ? this._unprojectPoint(this.pointer.x, this.pointer.y)
      : { x: this.pointer.x, y: this.pointer.y };
    var pointer = Object.freeze({
      active: this.pointer.active,
      type: this.pointer.type,
      x: round(this.pointer.x, 1),
      y: round(this.pointer.y, 1),
      logicalX: round(logicalPointer.x, 1),
      logicalY: round(logicalPointer.y, 1)
    });
    var tilt = Object.freeze({
      configured: this.tiltEnabled,
      enabled: this.tiltEnabled && !this.reducedMotion,
      reducedMotion: this.reducedMotion,
      source: this.sceneTilt.source,
      x: round(this.sceneTilt.x, 4),
      y: round(this.sceneTilt.y, 4),
      targetX: round(this.sceneTilt.targetX, 4),
      targetY: round(this.sceneTilt.targetY, 4),
      yawOffsetDegrees: round(this.sceneTilt.yawOffset, 2),
      pitchOffsetDegrees: round(this.sceneTilt.pitchOffset, 2),
      targetYawOffsetDegrees: round(
        this.sceneTilt.targetYawOffset,
        2
      ),
      targetPitchOffsetDegrees: round(
        this.sceneTilt.targetPitchOffset,
        2
      ),
      yawDegrees: round(
        this.baseYawDegrees +
          this.sceneTilt.yawOffset,
        2
      ),
      pitchDegrees: round(
        this.basePitchDegrees +
          this.sceneTilt.pitchOffset,
        2
      ),
      gyroSupported: this.gyroSupported,
      gyroListening: this.gyroListening,
      gyroPermission: this.gyroPermission,
      screenAngle: this._screenAngle()
    });

    return Object.freeze({
      version: VERSION,
      instanceId: this.instanceId,
      lifecycle: lifecycle,
      running: running,
      paused: !running,
      rafScheduled: Boolean(this.animationFrame),
      frameCount: this.totalFrames,
      count: this.particles.length,
      particleCount: this.particles.length,
      target: this.mode.target,
      hard: this.mode.hardMax,
      hardMax: this.mode.hardMax,
      mobile: this.mode.mobile,
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      renderDpr: this.renderDpr,
      renderScale: this.renderScale,
      maxFps: this.maxFps,
      color: this.color,
      config: config,
      canvas: canvas,
      listenerCount: this._listenerCount,
      resizeObserverActive: Boolean(this.resizeObserver),
      pointer: pointer,
      tilt: tilt,
      culling: this.cullActive,
      fps: round(this.fps, 1),
      lastDrawMs: round(this.lastDrawMs, 2),
      averageDrawMs: round(this.averageDrawMs, 2),
      visibleLinks: this.visibleLinkCount,
      pointerLinks: this.pointerLinkCount,
      totalFrames: this.totalFrames
    });
  };

  ParticleEngine.prototype.diagnostics =
    ParticleEngine.prototype.getDiagnostics;
  ParticleEngine.prototype.getSnapshot =
    ParticleEngine.prototype.getDiagnostics;
  ParticleEngine.prototype.snapshot =
    ParticleEngine.prototype.getDiagnostics;

  ParticleEngine.prototype.destroy = function () {
    if (this.destroyed) return false;
    if (this.sessionKey) this.saveSession(this.sessionKey);

    this.destroyed = true;
    this.runRequested = false;
    this._cancelAnimation();
    if (this.resizeFrame) {
      root.cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = 0;
    }
    this._unbindEvents();

    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    if (this.host && this.host.__subpageParticlesEngine === this) {
      try {
        delete this.host.__subpageParticlesEngine;
      } catch (_error) {
        this.host.__subpageParticlesEngine = null;
      }
    }

    this.particles.length = 0;
    this.grid.length = 0;
    clearBuckets(this.linkBuckets);
    clearBuckets(this.pointerBuckets);
    clearBuckets(this.opacityBuckets);
    return true;
  };


/** Экземпляр принадлежит одному фону страницы подписки. */
export function createAmbient(options) { return new ParticleEngine(options); }
