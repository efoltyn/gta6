// tools/lib/far-needs.mjs: what a house, a shop's front and a yard are made of, for the tools that raise them without the page
// (far-roofs, frontier-far-things, frontier-far-walls). One list: a new kit of parts is named here once.
const KITS = /^src\/(world\/(vegetation|treeaudit|forestlook|sand_look|dunes|rockscliffs|detail_kit|street_furniture|propkit|basekit|propmodels\w*|wallfix)|core\/wallskin|city\/(trades|window_glass|shop_signs|screens|forms|shopplans|estate_\w+|facades\/\w+))\.js$/;
export const isKit = (f) => KITS.test(f);
