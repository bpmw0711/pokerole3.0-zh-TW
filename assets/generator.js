// 隨機產生器：資料在 generator-data.js（由 tools/build_data.py 產生）；規則、角色卡畫面、篩選與匯入匯出都在 pkcore.js。
// 這支只負責頁面上的按鈕、歷史紀錄與分享連結。
(function(){
var G=window.GEN,P=PKCORE.make(G,{img:'../assets/art/',rules:'../rules/',data:''});
var D=P.D,sheet=document.getElementById('gsheet'),cur=null,hist=[];
var pg=P.panel(),back=document.getElementById('gback');
function nameOf(s){var x=D[s.i];return s.nick||x.z||x.n}
function saveHash(){try{history.replaceState(null,'','#s='+P.encode(cur))}catch(e){}}
var v=P.view(sheet,{
 get:function(){return cur},
 change:function(s,kind){if(kind==='render')document.title=nameOf(s)+' – 隨機產生器';saveHash()},
 tools:[['copy','複製文字'],['link','複製連結'],['io','匯入／匯出'],['print','列印']],
 action:function(a,s){
  if(a==='copy')P.copyText(P.asText(s),function(ok){v.msg(ok?'已複製文字':'無法複製，請手動選取')});
  else if(a==='link')P.copyText(location.href,function(ok){v.msg(ok?'已複製連結':'無法複製，請手動選取')});
  else if(a==='print')window.print();
  else if(a==='io')P.dialog({title:'匯入／匯出這隻寶可夢',uploadTitle:nameOf(s),
   hint:'文字是 <a href="https://pokepast.es/" target="_blank" rel="noopener">pokepast.es</a>（Pokémon Showdown）格式：第一行、特性、性格、招式用英文，Pokerole 專有的能力值、社交、技能等放在另外幾行，匯入時會讀回來。可貼上文字、pokepast.es 網址，或一般 Showdown 隊伍（缺的能力值會依階級隨機配點）。',
   text:P.toPaste(s),
   imports:[{label:'匯入並取代目前這隻',fn:function(r){push();cur=r.sets[0];back.disabled=false;v.render();return true}}]})}});
function push(){if(cur){hist.push(JSON.stringify(cur));if(hist.length>30)hist.shift()}back.disabled=!hist.length}
function generate(user){var s=pg.make();if(!s)return;
 push();cur=s;v.render();
 if(user&&window.matchMedia('(max-width:980px)').matches)sheet.scrollIntoView({block:'start'})}
document.getElementById('ggo').addEventListener('click',function(){generate(true)});
back.addEventListener('click',function(){if(!hist.length)return;cur=JSON.parse(hist.pop());this.disabled=!hist.length;v.render()});
var hm=location.hash.match(/^#s=(.+)$/),loaded=hm&&P.decode(hm[1]);
if(P.valid(loaded)){cur=loaded;v.render()}else generate(false);
})();
