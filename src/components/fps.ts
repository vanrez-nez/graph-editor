import { Application, Text, Ticker } from 'pixi.js'

export function addFpsDisplay(app: Application) {
  const fpsText = new Text({
    text: 'FPS: 0',
    style: { fontSize: 16, fill: 0x00ff00 },
  })
  fpsText.position.set(8, 8)
  app.stage.addChild(fpsText)

  app.ticker.add((ticker: Ticker) => {
    fpsText.text = `FPS: ${Math.round(ticker.FPS)}`
  })
}
