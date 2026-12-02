// 隨機產生器：資料在 generator-data.js（由 tools/build_data.py 產生）；規則、角色卡畫面、篩選與匯入匯出都在 pkcore.js。
// 這支只負責頁面上的按鈕與歷史紀錄。對外只用 pokepast 文字（docs/decisions-character-card.md C23–C26）。
(function(){
var G=window.GEN,P=PKCORE.make(G,{img:'../assets/art/',rules:'../rules/',data:''});
var D=P.D,sheet=document.getElementById('gsheet'),cur=null,hist=[];
var pg=P.panel(),back=document.getElementById('gback');
var INBOX='pk-card-inbox';// 角色卡頁開啟時會把這裡的寶可夢加進正在編輯的角色卡
function nameOf(s){var x=D[s.i];return s.nick||x.z||x.n}
var v=P.view(sheet,{
 get:function(){return cur},
 change:function(s,kind){if(kind==='render')document.title=nameOf(s)+' – 隨機產生器'},
 tools:[['card','加入我的角色卡'],['io','pokepast 文字（匯入／匯出）'],['print','列印']],
 action:function(a,s){
  if(a==='print')window.print();
  else if(a==='card'){
   try{var box=JSON.parse(localStorage.getItem(INBOX)||'[]');box.push(JSON.parse(JSON.stringify(s)));localStorage.setItem(INBOX,JSON.stringify(box))}
   catch(e){v.msg('瀏覽器不允許存資料，請改用 pokepast 文字');return}
   location.href='../card.html#pokemon'}
  else if(a==='io')P.dialog({title:'pokepast 文字',uploadTitle:nameOf(s),
   hint:'這是 <a href="https://pokepast.es/" target="_blank" rel="noopener">pokepast.es</a> 能顯示的格式：第一行的英文種名是給它找圖用的，其餘（特性、性格、招式、能力值等）都是中文，匯入時會全部讀回來。角色卡頁與戰場紀錄板也讀得懂。可貼上文字或讀取 .txt 檔；一般 Showdown 隊伍缺的能力值會依階級隨機配點。',
   text:P.toPaste(s),
   imports:[{label:'匯入並取代目前這隻',fn:function(r){push();cur=r.sets[0];back.disabled=false;v.render();return true}}]})}});
function push(){if(cur){hist.push(JSON.stringify(cur));if(hist.length>30)hist.shift()}back.disabled=!hist.length}
function generate(user){var s=pg.make();if(!s)return;
 push();cur=s;v.render();
 if(user&&window.matchMedia('(max-width:980px)').matches)sheet.scrollIntoView({block:'start'})}
document.getElementById('ggo').addEventListener('click',function(){generate(true)});
back.addEventListener('click',function(){if(!hist.length)return;cur=JSON.parse(hist.pop());this.disabled=!hist.length;v.render()});
generate(false);
})();
