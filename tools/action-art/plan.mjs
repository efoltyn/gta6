// node tools/action-art/plan.mjs [--city] > plan.json
// Run "plan /absolute/path/to/plan.json" inside shoot.mjs with the same flag.
// Capture on fresh local saves. Leave the window break and explosion for last.
const icons={
  'last-word': {eye:[.04,1.44,1.26],at:[0,1.51,0],fov:33},
  offshore:{eye:[-6.3,3.25,-9.1],at:[.8,2.55,2.7],fov:43},
  'dust-run':{eye:[0,1.57,10.15],at:[-.45,2.4,0],fov:46},
  lockdown:{eye:[.52,1.16,2],at:[0,1.25,0],fov:39},
  departure:{eye:[-9.4,10.25,40],at:[0,8.4,29],fov:39},
  nightmares:{eye:[0,1.29,1.64],at:[0,1.48,0],fov:35},
  'sea-hawks':{eye:[0,10.8,23],at:[0,8.5,0],fov:41}
};
const jobs=[];
const subjects=process.argv.includes('--city') ? ['last-word','freefall'] : [
  'red-line','dust-run','the-detail','vault','lockdown','nightmares','night-run','redline',
  'fox-two','beachhead','sea-hawks','intercept','offshore','tender','departure','broken-arrow'
];
for(const name of subjects){
  jobs.push([name,1600,900,'webp',{},name+'-w'], [name,810,1440,'webp',{},name+'-p']);
  if(icons[name]) jobs.push([name,768,768,'png',icons[name],name]);
  const id={'night-run':'city','broken-arrow':'frontier'}[name];
  if(!id)continue;
  jobs.push([name,1440,810,'jpeg',{frames:0},id+'-key'],[name,384,216,'jpeg',{frames:0},id+'-thumb']);
}
console.log(JSON.stringify(jobs,null,2));
