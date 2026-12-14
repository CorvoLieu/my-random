// Order matters: later files rely on cascade order from earlier ones.
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/wheel.css";
import "./styles/sticks.css";
import "./styles/panel.css";
import "./styles/popup.css";
import "./styles/sound-banner.css";
import "./styles/tet.css";

import "./app.js";
import { initTetDecor } from "./tet-decor";

initTetDecor();
