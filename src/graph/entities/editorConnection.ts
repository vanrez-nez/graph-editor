import { Container, Rectangle } from 'pixi.js'
import { renderEdgeSegments, type EdgeRenderStyle } from '../graphRendering'
import {
  createEdgeView,
  destroyEdgeView,
  type CreateEdgeViewParams,
  type EdgeView,
} from '../graphScene'
import { routeEdgeSegments, type EdgeEndpoint } from '../edgeRouting'
import { createEdgeHitArea } from '../edgeHitArea'
import type { GraphNodeTuple } from '../model'
import { applyOffsetPlans } from '../state/overlap'

type EdgeOffsetPlan = Parameters<typeof applyOffsetPlans>[1][number]

export class GraphEditorConnection {
  readonly index: number
  private readonly view: EdgeView

  constructor(params: CreateEdgeViewParams) {
    this.index = params.index
    this.view = createEdgeView(params)
  }

  attachTo(container: Container) {
    container.addChild(this.view.graphics)
  }

  destroy() {
    destroyEdgeView(this.view)
  }

  setVisible(visible: boolean) {
    this.view.graphics.visible = visible
  }

  isVisible() {
    return this.view.graphics.visible
  }

  setAlpha(alpha: number) {
    this.view.graphics.alpha = alpha
  }

  getAlpha() {
    return this.view.graphics.alpha
  }

  hasSegments() {
    return this.view.segments.length > 0
  }

  getBounds() {
    return this.view.bounds
  }

  getSegments() {
    return this.view.segments
  }

  get segments() {
    return this.view.segments
  }

  resolveRoute(params: {
    source: EdgeEndpoint
    target: EdgeEndpoint
    nodes: GraphNodeTuple[]
    linkCount: number
    getNodeHeight: (index: number) => number
  }) {
    this.view.segments = routeEdgeSegments(params)
    return this.view.segments
  }

  applyOffsetPlans(params: {
    plans: EdgeOffsetPlan[]
    nodes: GraphNodeTuple[]
    getNodeHeight: (index: number) => number
  }) {
    this.view.segments = applyOffsetPlans(
      this.view.segments,
      params.plans,
      {
        nodes: params.nodes,
        getNodeHeight: params.getNodeHeight,
      },
    )
    return this.view.segments
  }

  intersects(rect: Rectangle) {
    return !(
      rect.x + rect.width < this.view.bounds.x ||
      rect.x > this.view.bounds.x + this.view.bounds.width ||
      rect.y + rect.height < this.view.bounds.y ||
      rect.y > this.view.bounds.y + this.view.bounds.height
    )
  }

  render(params: {
    segments: Array<[number, number, number, number]>
    style: EdgeRenderStyle
    dashOffset: number
    hitTolerance: number
  }) {
    for (const child of this.view.graphics.removeChildren()) {
      child.destroy()
    }
    this.view.graphics.clear()
    this.view.graphics.visible = true
    this.view.segments = params.segments
    this.view.graphics.hitArea = createEdgeHitArea(params.segments, params.hitTolerance)
    const renderState = renderEdgeSegments(this.view.graphics, params.segments, params.style, params.dashOffset)
    this.view.bounds = renderState.bounds
  }
}
