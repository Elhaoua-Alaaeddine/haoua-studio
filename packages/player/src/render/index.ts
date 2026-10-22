// The renderers the editor's stage and slide thumbnails share with the player, so what an
// author sees is what learners get. No runtime, no LMS.
export { fitStage } from './fit';
export { formatVariable, numberingFor, numberLocale } from './format';
export { fontStack, type RenderContext, renderObject } from './objects';
export { renderRichText, type TextContext, updateVariables } from './rich-text';
export {
  renderSlide,
  type SlideView,
  setLayerVisible,
  setObjectVisible,
} from './slide';
