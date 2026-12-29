/* Interactive 3D robots on robots.html.
   The 3D library and each model load only after someone presses "Explore in 3D".
   Every mesh in a model is named after a subsystem key (data-part in the list beside it). */
(function () {
  "use strict";
  var figures = document.querySelectorAll("[data-robot-model]");
  if (!figures.length || !window.WebGLRenderingContext) return;
  var libUrl = new URL("vendor/three-viewer.min.js?v=1", document.currentScript.src).href;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var active = null;

  figures.forEach(function (figure) {
    var openButton = figure.querySelector("[data-open]");
    var status = figure.querySelector("[data-status]");
    openButton.hidden = false;
    openButton.addEventListener("click", function () {
      if (active) active.close();
      openButton.disabled = true;
      status.textContent = "Loading 3D model…";
      import(libUrl)
        .then(function (THREE) { return start(THREE, figure, status); })
        .then(function (viewer) {
          active = viewer;
          status.textContent = "Drag to turn. Select a subsystem to highlight it.";
          figure.querySelector("canvas").focus({ preventScroll: true });
        })
        .catch(function (error) {
          console.error(error);
          status.textContent = "The 3D model could not load. Check your connection and try again.";
        })
        .then(function () { openButton.disabled = false; });
    });
  });

  function start(THREE, figure, status) {
    var stage = figure.querySelector("[data-stage]");
    var tools = figure.querySelector("[data-tools]");
    var rows = Array.from(figure.closest("[data-robot]").querySelectorAll("[data-part]"));
    var loader = new THREE.GLTFLoader().setMeshoptDecoder(THREE.MeshoptDecoder);

    return new Promise(function (resolve, reject) {
      loader.load(figure.dataset.robotModel, resolve, function (e) {
        if (e.lengthComputable) status.textContent = "Loading 3D model… " + Math.round(100 * e.loaded / e.total) + "%";
      }, reject);
    }).then(function (gltf) {
      var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.toneMapping = THREE.NeutralToneMapping;
      var canvas = renderer.domElement;
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", figure.dataset.label + ". Use the arrow keys to turn it.");
      stage.appendChild(canvas);

      var scene = new THREE.Scene();
      var pmrem = new THREE.PMREMGenerator(renderer);
      var env = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
      scene.environment = env;
      scene.environmentIntensity = 0.75;
      var key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(1, 2, 1.5);
      scene.add(key);

      var meshes = [];
      gltf.scene.traverse(function (node) {
        if (!node.isMesh) return;
        node.material = node.material.clone();
        node.userData.part = partOf(node);
        meshes.push(node);
      });
      scene.add(gltf.scene);

      var box = new THREE.Box3().setFromObject(gltf.scene);
      var centre = box.getCenter(new THREE.Vector3());
      var radius = box.getSize(new THREE.Vector3()).length() / 2;
      var camera = new THREE.PerspectiveCamera(30, 1, radius / 50, radius * 20);
      var controls = new THREE.OrbitControls(camera, canvas);
      controls.enablePan = false;
      controls.enableZoom = false;          // page scroll stays page scroll; buttons zoom instead
      controls.enableDamping = !reduceMotion.matches;
      controls.maxPolarAngle = Math.PI * 0.6;
      controls.target.copy(centre);
      canvas.style.touchAction = "pan-y";   // sideways drags turn the robot, vertical ones scroll

      var home = (figure.dataset.view || "1,0.55,1").split(",").map(Number);
      function reset() {
        // back off until the whole robot is inside the frame
        var direction = new THREE.Vector3(home[0], home[1], home[2]).normalize();
        for (var d = radius; d < radius * 12; d *= 1.02) {
          camera.position.copy(centre).addScaledVector(direction, d);
          camera.lookAt(centre);
          camera.updateMatrixWorld();
          if (fits()) break;
        }
        controls.update();
      }
      var outline = [];                     // a sample of surface points, enough to frame the robot
      meshes.forEach(function (mesh) {
        var points = mesh.geometry.attributes.position;
        for (var i = 0; i < points.count; i += 40) outline.push(new THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld));
      });
      var probe = new THREE.Vector3();
      function fits() {
        return outline.every(function (point) {
          probe.copy(point).project(camera);
          return Math.abs(probe.x) < 0.9 && Math.abs(probe.y) < 0.9;
        });
      }
      function zoom(factor) {
        var offset = camera.position.clone().sub(centre);
        var length = Math.min(radius * 8, Math.max(radius * 1.1, offset.length() * factor));
        camera.position.copy(centre).add(offset.setLength(length));
        controls.update();
      }
      function turn(angle) {
        camera.position.sub(centre).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).add(centre);
        controls.update();
      }

      var dirty = true, frame = 0;
      controls.addEventListener("change", function () { dirty = true; });
      function loop() {
        frame = requestAnimationFrame(loop);
        controls.update();
        if (dirty) { dirty = false; renderer.render(scene, camera); }
      }
      function resize() {
        var w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        dirty = true;
      }

      var locked = null, shown;
      function highlight(part) {
        if (part === shown) return;
        shown = part;
        meshes.forEach(function (mesh) {
          var off = part && mesh.userData.part !== part;
          mesh.material.transparent = Boolean(off);
          mesh.material.opacity = off ? 0.1 : 1;
          mesh.material.depthWrite = !off;
          mesh.material.needsUpdate = true;
        });
        rows.forEach(function (row) { row.classList.toggle("is-hot", row.dataset.part === part); });
        dirty = true;
      }
      function choose(part) {
        locked = locked === part ? null : part;
        rows.forEach(function (row) { row.setAttribute("aria-pressed", String(row.dataset.part === locked)); });
        highlight(locked);
      }

      var ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), down = null;
      function pick(event) {
        var r = canvas.getBoundingClientRect();
        pointer.set((event.clientX - r.left) / r.width * 2 - 1, 1 - (event.clientY - r.top) / r.height * 2);
        ray.setFromCamera(pointer, camera);
        var hit = ray.intersectObjects(meshes, false)[0];
        return hit ? hit.object.userData.part : null;
      }
      var abort = new AbortController(), on = { signal: abort.signal };
      canvas.addEventListener("pointerdown", function (e) { down = [e.clientX, e.clientY]; }, on);
      canvas.addEventListener("click", function (e) {
        if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) {
          var part = pick(e);
          if (part || locked) choose(part || locked);
        }
      }, on);
      canvas.addEventListener("keydown", function (e) {
        if (e.key === "ArrowLeft") turn(-0.2);
        else if (e.key === "ArrowRight") turn(0.2);
        else return;
        e.preventDefault();
      }, on);
      rows.forEach(function (row) {
        row.disabled = false;
        row.setAttribute("aria-pressed", "false");
        row.addEventListener("click", function () { choose(row.dataset.part); }, on);
        row.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") highlight(row.dataset.part); }, on);
        row.addEventListener("pointerleave", function () { highlight(locked); }, on);
      });
      tools.addEventListener("click", function (e) {
        var action = e.target.closest("button") && e.target.closest("button").dataset.action;
        if (action === "in") zoom(0.8);
        if (action === "out") zoom(1.25);
        if (action === "reset") { if (locked) choose(locked); reset(); }
        if (action === "close") close();
      }, on);

      var observer = new ResizeObserver(resize);
      observer.observe(stage);
      figure.classList.add("is-live");
      tools.hidden = false;
      resize();
      reset();
      loop();

      function close() {
        cancelAnimationFrame(frame);
        abort.abort();
        observer.disconnect();
        highlight(null);
        rows.forEach(function (row) { row.disabled = true; row.removeAttribute("aria-pressed"); });
        controls.dispose();
        meshes.forEach(function (m) { m.geometry.dispose(); m.material.dispose(); });
        env.dispose();
        pmrem.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
        figure.classList.remove("is-live");
        tools.hidden = true;
        status.textContent = "";
        active = null;
      }
      return { close: close };
    });
  }

  function partOf(node) {
    for (; node; node = node.parent) if (/^part-/.test(node.name)) return node.name.slice(5);
    return null;
  }
})();
