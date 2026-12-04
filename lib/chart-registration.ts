"use client"

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  LogarithmicScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  // Controllers
  BarController,
  LineController,
  PieController,
  DoughnutController,
  PolarAreaController,
  RadarController,
  Title,
  SubTitle,
  Tooltip,
  Legend,
  RadialLinearScale,
  Filler,
  ScatterController,
  BubbleController,
  TimeScale
} from "chart.js"

// Import plugins
import { universalImagePlugin } from "./plugins/universal-image-plugin"
import { customLabelPlugin } from "./custom-label-plugin"
import exportPlugin from "./export-plugin"
import { enhancedTitlePlugin } from "./enhanced-title-plugin"
import { pie3dPlugin } from "./plugins/3d-pie-plugin"
import { bar3dPlugin } from "./plugins/3d-bar-plugin"
import { watermarkPlugin } from "./plugins/watermark-plugin"
import { gaugePlugin } from "./plugins/gauge-plugin"
import { funnelPlugin } from "./plugins/funnel-plugin"
import { waterfallPlugin } from "./plugins/waterfall-plugin"
import { chartLayerOverlayPlugin } from "./plugins/chart-layer-overlay"

// Date adapter for time scales - auto-registers with Chart.js
import 'chartjs-adapter-date-fns'

// Register all Chart.js components globally
ChartJS.register(
  CategoryScale,
  LinearScale,
  LogarithmicScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  // Controllers
  BarController,
  LineController,
  PieController,
  DoughnutController,
  PolarAreaController,
  RadarController,
  Title,
  SubTitle,
  Legend,
  RadialLinearScale,
  Filler,
  ScatterController,
  BubbleController,
  TimeScale,
  // Plugins
  universalImagePlugin,
  customLabelPlugin,
  exportPlugin,
  enhancedTitlePlugin,
  pie3dPlugin,
  bar3dPlugin,
  watermarkPlugin,
  gaugePlugin,
  funnelPlugin,
  waterfallPlugin,
  chartLayerOverlayPlugin,
  Tooltip
)

// Chart.js registration completed

export default ChartJS
