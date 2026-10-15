// Entry of the standalone player bundle (haoua-player.js + haoua-player.css) that ships
// inside every published package.
import './styles/player.css';
import { autoLaunch } from './launch';

export * from './index';

autoLaunch();
