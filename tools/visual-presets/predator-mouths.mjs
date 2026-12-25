import studio from "./wildlife-attachments.mjs";
const subjects=[];
for (const animal of ["polar_bear","shepherd","bengal_tiger","brown_bear","mastiff","black_bear","lion","snow_leopard","cheetah","gorilla","raccoon","pit","lab","mutt"]) {
  const breed=["shepherd","mastiff","pit","lab","mutt"].includes(animal) ? animal : null;
  const phases=["polar_bear","shepherd","bengal_tiger"].includes(animal) ?
    [["rest",0],["open",.31],["clamp",.51],["recover",.78]] : [["open",.31]];
  for (const [stage,phase] of phases) subjects.push({id:animal+"_"+stage,animal,breed,phase,
    label:animal.replaceAll("_"," ")+" / "+stage, focus:stage,view:"mouth"});
}
export default {...studio,id:"predator-mouths",title:"Predator bites",
  description:"Gang City and Frontier · Same camera and attack time for each pair. The panels follow the jaws from rest to the bite and release.",
  beforeLabel:"Before",afterLabel:"After",subjects};
