import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

const NO_OFFSET = { x: 0, y: 0 }
const UNMEASURED = { x: 0, y: Infinity }
const MOVE_STARTS_AT_PX = 10
const LAUNCHER_SPACE_PX = 64
const NAVBAR_ZONE_PX = 96

const between = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(Math.max(low, high), value))

export function useMove(margin: number, isOpen: boolean) {
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [wanted, setWanted] = useState(NO_OFFSET)
  const [room, setRoom] = useState(UNMEASURED)
  const lowest = isOpen ? -LAUNCHER_SPACE_PX : 0
  const drag = useRef<{ id: number; x: number; y: number; fromX: number; fromY: number } | null>(
    null
  )
  const moved = useRef(false)

  useLayoutEffect(() => {
    if (!box) return
    const measure = () =>
      setRoom({
        x: document.documentElement.clientWidth - box.offsetWidth - 2 * margin,
        y: window.innerHeight - box.offsetHeight - 2 * margin
      })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [box, margin, isOpen])

  const offset = { x: between(wanted.x, 0, room.x), y: between(wanted.y, lowest, room.y) }

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const pressed = (e.target as Element).closest('button')
    if (e.button !== 0 || (pressed && pressed !== e.currentTarget)) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      fromX: offset.x,
      fromY: offset.y
    }
    moved.current = false
  }

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const start = drag.current
    if (!start || start.id !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId))
      return
    const dx = start.x - e.clientX
    const dy = start.y - e.clientY
    if (!moved.current && Math.abs(dx) + Math.abs(dy) < MOVE_STARTS_AT_PX) return
    moved.current = true
    setWanted({
      x: between(start.fromX + dx, 0, room.x),
      y: between(start.fromY + dy, lowest, room.y)
    })
  }

  const onPointerEnd = (e: PointerEvent<HTMLElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null
  }

  return {
    boxRef: setBox,
    position: { right: margin + offset.x, bottom: margin + offset.y },
    isOverNavbar: room.y - offset.y + margin < NAVBAR_ZONE_PX,
    endsMove: (click: MouseEvent) => click.detail > 0 && moved.current,
    handle: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd
    }
  }
}

export type MoveHandle = ReturnType<typeof useMove>['handle']
