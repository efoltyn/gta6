// THE NIGHT IN FRONTIER: city-night's plates on the Frontier map.
import night from "./city-night.mjs";
export default Object.assign({}, night, { id: "frontier-night", title: "Frontier at night: the road between towns", urlParams: Object.assign({}, night.urlParams, { frontier: 1 }) });
