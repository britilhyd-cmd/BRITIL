/* BRITL style engine: rule-based outfit matching (fabric x colour x wearer). Shared by Suggest Me and the Showcase.
   c = {fabric,color,shade,gender,age,skin,height,build}. Not a machine-learning model; a transparent rule set. */
// ---------- recommendation engine ----------
const FAB={ // fabric -> product -> base score (0-5)
 'Cotton':{'Kurta / salwar':5,'Shirt / trousers':5,'Kidswear':5,'Dress / western':3,'Blouse':3,'Saree & ethnic wear':3,'Lehenga':1,'Suit / sherwani':1},
 'Silk':{'Blouse':5,'Saree & ethnic wear':5,'Lehenga':5,'Suit / sherwani':3,'Kurta / salwar':3,'Dress / western':2,'Kidswear':3,'Shirt / trousers':1},
 'Georgette':{'Dress / western':4,'Kurta / salwar':4,'Saree & ethnic wear':4,'Lehenga':3,'Blouse':3,'Kidswear':3,'Shirt / trousers':1,'Suit / sherwani':1},
 'Chiffon':{'Dress / western':4,'Saree & ethnic wear':4,'Blouse':3,'Lehenga':2,'Kurta / salwar':2,'Kidswear':2,'Shirt / trousers':1,'Suit / sherwani':0},
 'Linen':{'Shirt / trousers':5,'Kurta / salwar':4,'Dress / western':3,'Suit / sherwani':3,'Kidswear':3,'Blouse':2,'Saree & ethnic wear':2,'Lehenga':0},
 'Velvet':{'Lehenga':5,'Suit / sherwani':4,'Blouse':4,'Dress / western':3,'Kurta / salwar':2,'Kidswear':2,'Saree & ethnic wear':1,'Shirt / trousers':0},
 'Crepe':{'Dress / western':4,'Kurta / salwar':4,'Blouse':3,'Shirt / trousers':3,'Saree & ethnic wear':3,'Kidswear':3,'Lehenga':2,'Suit / sherwani':2},
 'Satin':{'Dress / western':5,'Blouse':3,'Lehenga':2,'Kurta / salwar':2,'Kidswear':2,'Shirt / trousers':2,'Saree & ethnic wear':2,'Suit / sherwani':1},
 'Net / lace':{'Lehenga':4,'Dress / western':4,'Blouse':3,'Saree & ethnic wear':3,'Kurta / salwar':2,'Kidswear':2,'Shirt / trousers':0,'Suit / sherwani':0},
 'Denim':{'Shirt / trousers':4,'Dress / western':3,'Kidswear':3,'Kurta / salwar':1,'Blouse':1,'Saree & ethnic wear':0,'Lehenga':0,'Suit / sherwani':1},
 'Wool blend':{'Suit / sherwani':5,'Shirt / trousers':3,'Dress / western':2,'Kurta / salwar':2,'Kidswear':2,'Blouse':1,'Saree & ethnic wear':1,'Lehenga':0},
 'Other / not sure':{}};
const BRIGHT=['Red','Orange','Yellow','Pink'],RICH=['Maroon','Navy','Purple','Green','Teal','Blue'],NEUTRAL=['Black','White','Grey','Brown'];
const SKIN_GOOD={fair:['Maroon','Navy','Teal','Purple','Green','Blue','Pink','Red'],medium:['Red','Maroon','Green','Teal','Orange','Yellow','Navy','White','Blue'],deep:['Yellow','Orange','Pink','Red','White','Blue','Purple','Green','Teal']};
const SKIN_POOR={fair:['Yellow','Grey'],medium:['Grey','Brown'],deep:['Brown','Grey']};
const SKINNAME={fair:'fair',medium:'medium',deep:'deep'};
const FESTIVE=['Blouse','Saree & ethnic wear','Lehenga','Suit / sherwani'],FORMAL=['Shirt / trousers','Suit / sherwani'];
const VOLUME=['Net / lace','Satin','Velvet','Georgette'];

function candidates(g,age){if(age<13)return['Kidswear'];if(g==='Men'||g==='Boys')return['Shirt / trousers','Kurta / salwar','Suit / sherwani'];return['Blouse','Saree & ethnic wear','Lehenga','Kurta / salwar','Dress / western','Shirt / trousers']}
function styleFor(p,c){const {height,build,gender,age}=c,short=height==='short',tall=height==='tall',full=build==='full'||build==='plus',slim=build==='slim',m=gender==='Men'||gender==='Boys';
 switch(p){
 case 'Blouse':return[full?'Princess-cut blouse with a V or deep-round neck':slim?'Padded boat-neck or puff-sleeve blouse':'Back-detail blouse with elbow sleeves',short?'Keep the neckline deep and sleeves short to elongate the torso.':full?'Princess seams give shape; keep sleeves just above the elbow.':'Contrast piping or a keyhole back lifts the look.'];
 case 'Saree & ethnic wear':return[tall?'Bold-border saree with a ready pre-draped pleat style':short?'Light-pleat saree with a narrow border and high-waist petticoat':'Classic saree with fall and pico finish',short?'Thin borders and a high waist add visual height.':full?'Soft drape with fewer pleats avoids bulk at the waist.':'Pair with a contrast blouse for definition.'];
 case 'Lehenga':return[short?'High-waist A-line lehenga with a short, fitted choli':tall?'Full-flare panelled lehenga with a long choli':'Flared lehenga with a cape or dupatta drape',full?'Choose a lightly pleated skirt and a structured choli.':short?'Avoid very heavy hem work; keep the volume at the hip, not the waist.':'Heavier borders look best on a long frame.'];
 case 'Kurta / salwar':return m?[tall?'Long straight kurta with churidar':short?'Knee-length kurta with a slim pyjama':'Straight kurta with pathani or churidar bottom','Mandarin collar and side slits keep the line clean.']:[tall?'Long flared anarkali with palazzo':short?'Straight knee-length kurta with churidar, vertical embroidery':full?'A-line kurta with straight pants and a V-neck':'Flared kurta set with a contrast dupatta',short?'Vertical lines and a V-neck add height.':full?'A-line cuts skim the waist and hips.':'A flared hem balances a slim frame.'];
 case 'Shirt / trousers':return m?[full?'Regular-fit shirt with a straight trouser, mid-rise':slim?'Slim-fit shirt with a layered collar':'Tailored shirt with pleated trouser','Fit across the shoulder first; the rest can be taken in.']:['Tailored shirt with high-waist trousers',short?'High-waist trousers lengthen the legs.':'Straight-leg trousers work for most builds.'];
 case 'Suit / sherwani':return[tall?'Two-button suit or knee-length sherwani':short?'Single-breasted suit with a slightly shorter jacket':'Classic two-piece suit or short sherwani',full?'Single-breasted with a darker shade slims the silhouette.':'Structured shoulders add presence.'];
 case 'Dress / western':return[short?'Fit-and-flare dress ending just above the knee':tall?'Maxi or midi dress with a defined waist':full?'Wrap or A-line dress with a V-neck':'Empire-line or fit-and-flare dress',short?'A defined waist and a knee-length hem elongate the legs.':full?'A wrap waist flatters most figures.':'A belt or waist seam adds definition.'];
 case 'Kidswear':return[age<=3?'Soft frock or romper with easy elastic fit':c.gender==='Boys'?'Kurta-pyjama or shirt with shorts':'Frock, lehenga-choli or kurta set','Leave growing room in the seams and use soft inner lining.'];
 }return['',''];}

function scoreOne(p,c){let sc=(FAB[c.fabric]||{})[p];const reasons=[];
 if(sc==null){sc=2;reasons.push('Fabric type is open, so this is judged on colour and the wearer.')}else if(sc>=4)reasons.push(c.fabric+' is an excellent fabric for this outfit.');else if(sc>=3)reasons.push(c.fabric+' works well for this outfit.');else if(sc<=1)reasons.push(c.fabric+' is not the usual choice for this outfit.');
 const col=c.color;
 if(FESTIVE.includes(p)&&(BRIGHT.includes(col)||RICH.includes(col))){sc+=1;reasons.push(col+' gives the rich, festive look this outfit calls for.')}
 if(FORMAL.includes(p)&&(['Navy','Grey','Black','White','Blue','Brown'].includes(col))){sc+=1;reasons.push(col+' reads smart and formal.')}
 if(FORMAL.includes(p)&&BRIGHT.includes(col)&&!FESTIVE.includes(p)){sc-=1}
 if(p==='Kidswear'&&(BRIGHT.includes(col)||col==='Pink'||col==='Blue')){sc+=1;reasons.push('Bright colours are playful and easy to spot on kids.')}
 if(c.shade==='light'&&['Dress / western','Kidswear','Kurta / salwar','Shirt / trousers'].includes(p)){sc+=.5;reasons.push('A light shade keeps everyday wear fresh and breathable.')}
 if(c.shade==='deep'&&(FESTIVE.includes(p)||p==='Suit / sherwani')){sc+=.5;reasons.push('A deep shade looks luxurious for occasion wear.')}
 if(SKIN_GOOD[c.skin].includes(col)){sc+=1;reasons.push(col+' flatters '+SKINNAME[c.skin]+' skin tones.')}
 if(SKIN_POOR[c.skin].includes(col)){sc-=1;reasons.push(col+' can wash out '+SKINNAME[c.skin]+' skin; add a contrast border or lining near the face.')}
 if(c.height==='short'&&p==='Lehenga'){sc-=.5}
 if(c.height==='tall'&&['Lehenga','Dress / western','Suit / sherwani'].includes(p)){sc+=.5;reasons.push('A taller frame carries length and flare beautifully.')}
 if(c.height==='short'&&['Saree & ethnic wear','Kurta / salwar','Dress / western'].includes(p)){sc+=.5;reasons.push('This cut can be styled to add visual height.')}
 if((c.build==='full'||c.build==='plus')&&VOLUME.includes(c.fabric)&&p!=='Lehenga'){sc-=1;reasons.push(c.fabric+' adds volume; a lining or structured cut keeps it sleek.')}
 if((c.build==='full'||c.build==='plus')&&['Cotton','Crepe','Linen'].includes(c.fabric)){sc+=.5;reasons.push(c.fabric+' drapes with structure and sits comfortably.')}
 if(c.build==='slim'&&VOLUME.concat(['Velvet']).includes(c.fabric)){sc+=.5;reasons.push(c.fabric+' adds body to a slim frame.')}
 if(c.age>=50&&['Kurta / salwar','Saree & ethnic wear','Blouse','Shirt / trousers'].includes(p)){sc+=.5;reasons.push('A comfort-first fit for this age group.')}
 if(c.age>=13&&c.age<18&&p==='Suit / sherwani'){sc-=.5}
 const pct=Math.max(30,Math.min(97,Math.round(40+sc*7)));const [style,tip]=styleFor(p,c);return{p,pct,style,tip,reasons:reasons.slice(0,5),sc}}
function recommend(c){return candidates(c.gender,c.age).map(p=>scoreOne(p,c)).sort((a,b)=>b.sc-a.sc).slice(0,3)}


window.BRITLEngine={scoreOne,recommend,candidates,styleFor,FAB};
