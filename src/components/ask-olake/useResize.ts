import { useRef, useState, type PointerEvent } from 'react'

const DEFAULT_SIZE = { w: 400, h: 560 }
const EXPANDED_SIZE = { w: 720, h: 720 }
const MIN_SIZE = { w: 320, h: 360 }
const DRAG_STARTS_AT_PX = 4

function clampSize(w: number, h: number) {
  const maxW = Math.max(MIN_SIZE.w, window.innerWidth - 40)
  const maxH = Math.max(MIN_SIZE.h, window.innerHeight - 104)
  return {
    w: Math.round(Math.min(maxW, Math.max(MIN_SIZE.w, w))),
    h: Math.round(Math.min(maxH, Math.max(MIN_SIZE.h, h)))
  }
}

export function useResize() {
  const [size, setSize] = useState(DEFAULT_SIZE)
  const drag = useRef<{ x: number; y: number; w: number; h: number; moved: boolean } | null>(null)
  const dragged = useRef(false)

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, w: size.w, h: size.h, moved: false }
    dragged.current = false
  }

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const start = drag.current
    if (!start) return
    const dx = start.x - e.clientX
    const dy = start.y - e.clientY
    if (!start.moved && Math.abs(dx) + Math.abs(dy) < DRAG_STARTS_AT_PX) return
    start.moved = true
    setSize(clampSize(start.w + dx, start.h + dy))
  }

  const onPointerEnd = () => {
    dragged.current = drag.current?.moved ?? false
    drag.current = null
  }

  const onClick = () => {
    if (dragged.current) {
      dragged.current = false
      return
    }
    const expanded = clampSize(EXPANDED_SIZE.w, EXPANDED_SIZE.h)
    setSize((prev) => (prev.w >= expanded.w && prev.h >= expanded.h ? DEFAULT_SIZE : expanded))
  }

  return {
    size,
    handle: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onClick
    }
  }
}
