// node tools/action-art/plan.mjs > plan.json then "plan /path/to/plan.json" in shoot.mjs.
const icons={
  'broken-arrow': {eye:[-4,131,46],at:[1,72,0],fov:46,ground:'none',fill:.56,power:.7,rim:1.2,roll:-.07,badge:{sun:'#ffdb65',stops:[[0,'#350a43'],[.52,'#f54320'],[1,'#ff9635']]}},
  'last-word': {eye:[.04,1.44,1.26],at:[0,1.51,0],fov:33},
  offshore:{eye:[-7.3,3,-6.7],at:[.8,2.05,2.7],fov:44},
  'night-run':{eye:[4,1.37,5.42],at:[1.58,.49,1.01],fov:41,roll:-.155,ground:'none',exposure:1.02,badge:{sun:'#14bced',stops:[[0,'#041452'],[.55,'#2a56f6'],[1,'#14bedd']]}},
  'dust-run':{eye:[0,1.57,9.7],at:[0,2.4,0],fov:44},
  lockdown:{eye:[.52,1.16,2],at:[0,1.25,0],fov:39},
  departure:{eye:[-9.4,10.25,40],at:[0,8.4,29],fov:39},
  nightmares:{eye:[0,1.29,1.64],at:[0,1.48,0],fov:35},
  'sea-hawks':{eye:[0,10.8,23],at:[0,8.5,0],fov:41}
};
const jobs=[];
const subjects=['broken-arrow','night-run','departure','last-word','vault','fox-two','nightmares','the-detail','red-line','sea-hawks','beachhead','redline','intercept','freefall','dust-run','offshore','tender','lockdown'];
for(const name of subjects){
  jobs.push([name,1600,900,'webp',{},name+'-w'], [name,810,1440,'webp',{},name+'-p']);
  if(icons[name]) jobs.push([name,768,768,'png',icons[name],name]);
}
for(const [name,id] of [['night-run','city'],['broken-arrow','frontier']]){
  jobs.push([name,1440,810,'jpeg',{},id+'-key'],[name,384,216,'jpeg',{},id+'-thumb']);
}
for(const [name,key] of [['night-run','ganglife'],['broken-arrow','frontier']]){
  jobs.push([name,192,192,'png',icons[name],'icon-'+key]);
}
jobs.push(['night-run',1024,1024,'png',icons['night-run'],'app']);
console.log(JSON.stringify(jobs,null,2));
