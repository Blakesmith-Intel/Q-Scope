// Dedicated, isolated preview entrypoint. Only the protected cyclone route.
import {relayPrivateCycloneSnapshot} from "../relay/qscope-cyclone-private-cache-v1.js";
export default {fetch:relayPrivateCycloneSnapshot};
