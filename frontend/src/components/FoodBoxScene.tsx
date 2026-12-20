import {
  AmbientLight,
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three'
import { useEffect, useRef } from 'react'

const GREEN = 0x1f7a4d
const BOX = { halfW: 0.95, halfD: 0.7, height: 0.46, floor: 0.1 } // size of the box, in scene units
const LIFT = 0.9 // how high a piece of food floats while it is held
const LIMIT = { x: 4.0, z: 1.5 } // food cannot be carried further than this from the middle
// Where food rests inside the box: three across, two deep.
const SLOTS = [-0.55, 0, 0.55].flatMap((x) => [-0.4, 0.1].map((z) => new Vector3(x, BOX.floor, z)))

/** A flat-shaded, slightly rough material in one colour. */
const paint = (color: number) =>
  new MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, side: DoubleSide })

/** Puts a mesh in a group at a position. */
function part(group: Group, geometry: BufferGeometry, color: number, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, paint(color))
  mesh.position.set(x, y, z)
  group.add(mesh)
  return mesh
}

// The pieces of food. Each one stands on y = 0 and is about 0.5 tall.
const FOODS: (() => Group)[] = [
  () => {
    const apple = new Group()
    part(apple, new IcosahedronGeometry(0.27, 1), 0xd9503f, 0, 0.27, 0)
    part(apple, new CylinderGeometry(0.02, 0.02, 0.12, 5), 0x6b4423, 0, 0.55, 0)
    part(apple, new SphereGeometry(0.1, 5, 3), 0x4f9d4f, 0.09, 0.56, 0).scale.set(1.5, 0.3, 0.8)
    return apple
  },
  () => {
    const bread = new Group()
    const loaf = part(bread, new CapsuleGeometry(0.17, 0.42, 3, 8), 0xd9a45b, 0, 0.2, 0)
    loaf.rotation.z = Math.PI / 2
    loaf.scale.set(1, 1, 1.2)
    return bread
  },
  () => {
    const carrot = new Group()
    const root = part(carrot, new ConeGeometry(0.12, 0.55, 6), 0xf08a24, 0, 0.14, 0)
    root.rotation.z = Math.PI / 2
    root.position.set(0, 0.14, 0)
    for (const z of [-0.04, 0, 0.04]) {
      const leaf = part(carrot, new ConeGeometry(0.04, 0.2, 4), 0x4f9d4f, 0.34, 0.16, z)
      leaf.rotation.z = -Math.PI / 2
    }
    return carrot
  },
  () => {
    const banana = new Group()
    const arc = part(banana, new TorusGeometry(0.3, 0.07, 5, 10, 2.2), 0xf2c94c, 0, 0.12, 0)
    arc.rotation.set(-Math.PI / 2, 0, Math.PI / 2 - 1.1)
    arc.position.set(0, 0.07, 0)
    return banana
  },
  () => {
    const tomato = new Group()
    part(tomato, new IcosahedronGeometry(0.25, 1), 0xe0412f, 0, 0.25, 0).scale.y = 0.85
    part(tomato, new ConeGeometry(0.1, 0.07, 5), 0x3f8f4a, 0, 0.47, 0)
    return tomato
  },
  () => {
    const cheese = new Group()
    const wedge = part(cheese, new CylinderGeometry(0.3, 0.3, 0.22, 3), 0xf4cf4a, 0, 0.11, 0)
    wedge.rotation.y = Math.PI / 6
    part(cheese, new SphereGeometry(0.04, 4, 3), 0xd9ac2a, 0.12, 0.23, 0.02)
    return cheese
  },
]
// Where each piece starts: some on the left of the box, some on the right.
const STARTS: [number, number][] = [
  [-3.4, 0.7],
  [-2.5, -0.6],
  [-1.9, 1.0],
  [2.0, 0.9],
  [2.7, -0.6],
  [3.2, 0.6],
]

/** The open cardboard box, with its flaps folded out and a green tape band. */
function buildBox() {
  const box = new Group()
  const { halfW: w, halfD: d, height: h } = BOX
  const wall = (
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    color = 0xc99a5b,
  ) => part(box, new BoxGeometry(sx, sy, sz), color, x, y, z)
  wall(w * 2, 0.06, d * 2, 0, 0.03, 0) // the bottom
  wall(w * 2, h, 0.06, 0, h / 2, d) // front
  wall(w * 2, h, 0.06, 0, h / 2, -d) // back
  wall(0.06, h, d * 2, -w, h / 2, 0) // left
  wall(0.06, h, d * 2, w, h / 2, 0) // right
  wall(0.5, h + 0.005, 0.07, 0, h / 2, d + 0.005, GREEN) // tape down the front

  // Flaps, each hinged on the top edge of a wall.
  const flap = (sx: number, sz: number, x: number, z: number, tiltX: number, tiltZ: number) => {
    const hinge = new Group()
    hinge.position.set(x, h, z)
    hinge.rotation.set(tiltX, 0, tiltZ)
    const sheet = part(hinge, new BoxGeometry(sx, 0.04, sz), 0xdcae70, 0, 0, 0)
    sheet.position.set(0, 0, 0)
    sheet.position.x = tiltZ === 0 ? 0 : (tiltZ > 0 ? -1 : 1) * (sx / 2)
    sheet.position.z = tiltX === 0 ? 0 : (tiltX > 0 ? 1 : -1) * (sz / 2)
    box.add(hinge)
  }
  flap(w * 2, 0.5, 0, d, 2.3, 0) // front, folded down
  flap(w * 2, 0.5, 0, -d, -2.0, 0) // back, tipped up and out
  flap(0.45, d * 2, -w, 0, 0, 2.2)
  flap(0.45, d * 2, w, 0, 0, -2.2)
  return box
}

type Piece = {
  group: Group
  shadow: Mesh
  target: Vector3
  slot: number | null // which place in the box it sits in, if any
}

/** A box and some food around it. Drag the food into the box. */
export default function FoodBoxScene() {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      return // no WebGL here: the page works without the picture
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const canvas = renderer.domElement
    host.appendChild(canvas)

    const scene = new Scene()
    const camera = new PerspectiveCamera(32, 1, 0.1, 60)
    scene.add(new AmbientLight(0xffffff, 1.7))
    const sun = new DirectionalLight(0xffffff, 2.1)
    sun.position.set(3, 6, 4)
    scene.add(sun)
    scene.add(buildBox())

    // A soft round patch of ground under everything.
    const ground = new Mesh(new CircleGeometry(4.0, 48), new MeshBasicMaterial({ color: 0xeef5ef }))
    ground.rotation.x = -Math.PI / 2
    ground.scale.set(1, 0.42, 1)
    ground.position.y = -0.01
    scene.add(ground)

    const pieces: Piece[] = FOODS.map((make, i) => {
      const group = make()
      const [x, z] = STARTS[i]!
      group.position.set(x, 0, z)
      group.rotation.y = i * 1.3
      scene.add(group)
      const shadow = new Mesh(
        new CircleGeometry(0.3, 14),
        new MeshBasicMaterial({ color: 0x1f2a24, transparent: true, opacity: 0.18 }),
      )
      shadow.rotation.x = -Math.PI / 2
      scene.add(shadow)
      return { group, shadow, target: new Vector3(x, 0, z), slot: null }
    })

    // Fit the whole scene to the width of the box this sits in.
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host
      if (!w || !h) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      const reach = 4.2 // how far from the middle the food starts, plus a margin
      const distance = Math.max(
        5.4,
        reach / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect),
      )
      const tilt = 0.62 // looking down at this angle
      camera.position.set(0, 0.2 + Math.sin(tilt) * distance, Math.cos(tilt) * distance)
      camera.lookAt(0, 0.2, 0)
      camera.updateProjectionMatrix()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(host)

    // ---- picking food up and putting it down ----
    const raycaster = new Raycaster()
    const pointer = new Vector2()
    const liftPlane = new Plane(new Vector3(0, 1, 0), -LIFT)
    const rimPlane = new Plane(new Vector3(0, 1, 0), -BOX.height)
    const groundPlane = new Plane(new Vector3(0, 1, 0), 0)
    const hit = new Vector3()
    // Where the pointer is on the box's rim and on the ground: that is what a person sees.
    const overRim = new Vector3()
    const onGround = new Vector3()
    let held: Piece | null = null

    const aim = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(pointer, camera)
    }
    const pieceAt = () => {
      const [first] = raycaster.intersectObjects(
        pieces.map((p) => p.group),
        true,
      )
      let object: Object3D | null = first?.object ?? null
      while (object && !pieces.some((p) => p.group === object)) object = object.parent
      return pieces.find((p) => p.group === object) ?? null
    }

    const onDown = (event: PointerEvent) => {
      aim(event)
      const piece = pieceAt()
      if (!piece) return
      held = piece
      held.slot = null
      canvas.setPointerCapture(event.pointerId)
      canvas.style.cursor = 'grabbing'
      onMove(event)
    }
    const onMove = (event: PointerEvent) => {
      aim(event)
      if (!held) {
        canvas.style.cursor = pieceAt() ? 'grab' : 'default'
        return
      }
      raycaster.ray.intersectPlane(rimPlane, overRim)
      raycaster.ray.intersectPlane(groundPlane, onGround)
      if (raycaster.ray.intersectPlane(liftPlane, hit)) {
        held.target.set(
          Math.max(-LIMIT.x, Math.min(LIMIT.x, hit.x)),
          LIFT,
          Math.max(-LIMIT.z, Math.min(LIMIT.z, hit.z)),
        )
      }
    }
    const onUp = () => {
      if (!held) return
      const piece = held
      held = null
      canvas.style.cursor = 'grab'
      // Judge by what the person sees: is the pointer over the open top of the box?
      const overBox =
        Math.abs(overRim.x) < BOX.halfW + 0.1 && Math.abs(overRim.z) < BOX.halfD + 0.15
      const free = SLOTS.findIndex((_, i) => !pieces.some((p) => p.slot === i))
      const x = Math.max(-LIMIT.x, Math.min(LIMIT.x, onGround.x))
      const z = Math.max(-LIMIT.z, Math.min(LIMIT.z, onGround.z))
      if (overBox && free >= 0) {
        piece.slot = free
        piece.target.copy(SLOTS[free]!)
      } else if (Math.abs(x) < BOX.halfW + 0.5 && Math.abs(z) < BOX.halfD + 0.5) {
        // Dropped on a full box, or on its side: set it down next to the box instead.
        piece.target.set((x < 0 ? -1 : 1) * (BOX.halfW + 0.9), 0, z)
      } else {
        piece.target.set(x, 0, z)
      }
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)

    // ---- drawing ----
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let last = performance.now()
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const ease = still ? 1 : 1 - Math.exp(-dt * 14)
      for (const piece of pieces) {
        const { group, shadow, target } = piece
        group.position.lerp(target, ease)
        if (!still && piece !== held) group.rotation.y += dt * 0.4
        const height = group.position.y
        shadow.position.set(group.position.x, 0.005, group.position.z)
        shadow.scale.setScalar(Math.max(0.5, 1 - height * 0.35))
        shadow.visible = piece.slot === null // food in the box sits on cardboard
      }
      renderer.render(scene, camera)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    canvas.style.cursor = 'default'

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      // Free the graphics memory the scene used.
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          ;(object.geometry as BufferGeometry).dispose()
          ;(object.material as Material).dispose()
        }
      })
      renderer.dispose()
      canvas.remove()
    }
  }, [])

  return (
    <div className="food-scene">
      <div ref={hostRef} className="food-scene-canvas" />
      <p className="hint">Pick up the food and drop it in the box.</p>
    </div>
  )
}
