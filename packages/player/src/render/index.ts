// The renderers the editor's stage and slide thumbnails share with the player, so what an
// author sees is what learners get. No runtime, no LMS.
export {
  animationPose,
  applyPoseAt,
  clearPose,
  edgePose,
  entranceOf,
  exitOf,
  type Pose,
  type PoseContext,
  playAnimation,
  poseAt,
  textParts,
} from './animation';
export { fitStage } from './fit';
export { customFontRules, fontFileRules } from './font-files';
export { formatVariable, numberingFor, numberLocale } from './format';
export {
  applyMotionAt,
  clearMotion,
  MOTION_REST,
  type MotionPose,
  motionPoseAt,
  playMotion,
} from './motion';
export { fontStack, lineHeightFor, type RenderContext, renderObject, setFont } from './objects';
export {
  controlPoint,
  easePath,
  movedAt,
  type Offset,
  pathIn,
  pathMirrored,
  pathOffset,
  pathOrigin,
  pathPoints,
  pointOnPath,
  type TimedMove,
  timedMoves,
} from './paths';
export { renderRichText, type TextContext, updateVariables } from './rich-text';
export {
  renderSlide,
  type SlideView,
  setLayerVisible,
  setObjectVisible,
} from './slide';
export { applyLook, currentLook, type PassingState, watchPointer } from './states';
