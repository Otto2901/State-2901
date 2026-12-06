// State 2901 profile for run.js: fake Supabase data, screens, click-through flow.
// Mock rows must use the app's real column names (team_name, emoji, string ids...),
// otherwise screens show "undefined"/empty and look broken when the app is fine.
const initScript = `
(function(){
  var now=Date.now(), day=864e5;
  function iso(ms){ return new Date(ms).toISOString(); }
  var ws=new Date(); ws.setUTCHours(0,0,0,0); ws.setUTCDate(ws.getUTCDate()-((ws.getUTCDay()+6)%7));
  var AL=['HUM','SEA','FAL','BST','WLF','LHC','DND','FAM','CHB'];
  var names=['Otto','Bob','Alice','Kara','Zed','Mira','Rook','Lyra','Vex','Nox','Tamsin','Iris'];
  var DATA={
    players:names.map(function(n,i){ return {name:n,created_at:iso(now-i*day),status:i===11?'pending':'approved',player_id:String(40000000+i*137),alliance:AL[i%9]}; }),
    admin_roles:[{player_name:'Bob',role:'moderator'},{player_name:'Alice',role:'rally_admin'}],
    rotation_state:{id:1,top4_order:AL.slice(0,4),bot5_order:AL.slice(4),week_start:ws.toISOString(),current_turn:2,selections_done:false,force_open:false,force_closed:false,updated_at:iso(now-day)},
    rotation_selections:[],
    location_rewards:[],
    alliance_reps:[{player_name:'Otto',alliance:'HUM'},{player_name:'Bob',alliance:'SEA'}],
    transfer_periods:{id:'p1',name:'October migration',normal_limit:5,special_limit:1,power_cap:200000000,is_active:true},
    transfer_invites:[{id:'i1',period_id:'p1',player_id:'51234567',player_name:'Ghost',power:182000000,fc_level:'FC-5',state_num:'2744',alliance:'HUM',invite_type:'normal',status:'accepted'},{id:'i2',period_id:'p1',player_id:'51200001',player_name:'Raven',power:154000000,fc_level:'FC-4',state_num:'2810',alliance:'SEA',invite_type:'normal',status:'pending',notes:'Joins after SvS'},{id:'i3',period_id:'p1',player_id:'51200002',player_name:'Titan',power:260000000,fc_level:'FC-8',state_num:'2655',invite_type:'special',status:'pending'},{id:'i4',period_id:'p1',player_id:'51200003',player_name:'Moth',power:90000000,fc_level:'FC-2',state_num:'2901',invite_type:'normal',status:'rejected'}],
    id_change_requests:[],
    cj_teams:[{id:'c1',team_name:'Team Alpha',alliance:'HUM',created_at:iso(now-day)},{id:'c2',team_name:'Team Bravo',alliance:'HUM',created_at:iso(now-day)}],
    cj_team_members:[{id:1,team_id:'c1',player_name:'Bob',position:0},{id:2,team_id:'c1',player_name:'Kara',position:1},{id:3,team_id:'c1',player_name:'Nox',position:2},{id:4,team_id:'c2',player_name:'Zed',position:0}],
    rules_topics:[{id:'r1',title:'Attack rules',emoji:'⚔️',description:'When and who you may hit',content:'## Rules\\n- No hitting farms\\n- Respect NAP',order_index:0},{id:'r2',title:'Migration',emoji:'✈️',description:'Transfer etiquette',content:'Text',order_index:1}],
    library_entries:[{id:'l1',title:'Hero guide',emoji:'📘',description:'Best heroes per gen',content:'Text',order_index:0}],
    notifications:[],
    war_heroes:[{id:1,name:'Jeronimo',class:'infantry'},{id:2,name:'Molly',class:'lancer'},{id:3,name:'Zinman',class:'marksman'}],
    war_teams:[{id:'w1',team_name:'Rally 1',alliance:'HUM',leader_name:'Otto',formation_type:'Attack',hero1:1,hero2:2,hero3:3,infantry_pct:50,lancer_pct:20,marksman_pct:30,created_at:iso(now-day)},{id:'w2',team_name:'Rally 2',alliance:'HUM',leader_name:'Kara',formation_type:'Attack',hero1:1,hero2:2,hero3:3,infantry_pct:60,lancer_pct:20,marksman_pct:20,created_at:iso(now-day)},{id:'w3',team_name:'Garrison',alliance:'HUM',leader_name:'Nox',formation_type:'Defense',hero1:1,hero2:2,hero3:3,infantry_pct:40,lancer_pct:30,marksman_pct:30,created_at:iso(now-day)},{id:'w4',team_name:'Rally 1',alliance:'SEA',leader_name:'Bob',formation_type:'Attack',hero1:1,hero2:2,hero3:3,infantry_pct:50,lancer_pct:25,marksman_pct:25,created_at:iso(now-day)}],
    war_team_members:[{id:1,team_id:'w1',player_name:'Bob',position:0,hero1:1},{id:2,team_id:'w1',player_name:'Alice',position:1,hero1:2},{id:3,team_id:'w2',player_name:'Zed',position:0,hero1:1},{id:4,team_id:'w2',player_name:'Ivy',position:1,hero1:1},{id:5,team_id:'w2',player_name:'Rook',position:2,hero1:2},{id:6,team_id:'w3',player_name:'Moss',position:0,hero1:1},{id:7,team_id:'w4',player_name:'Lark',position:0,hero1:3}],
    alliance_colors:[],
    presidency_queues:[{type:'sfc',alliances:['HUM','SEA','FAL']},{type:'supreme',alliances:['BST','WLF']}],
    presidency_records:[{id:'pr1',type:'sfc',event_date:'2026-09-20',outcome:'won',alliance:'HUM',president_name:'Otto',has_tm:true,created_at:iso(now-10*day)},{id:'pr2',type:'supreme',event_date:'2026-09-27',outcome:'lost',created_at:iso(now-4*day)},{id:'pr3',type:'sfc',event_date:'2026-10-05',outcome:'lost',alliance:'SEA',president_name:'Kara',has_tm:true,created_at:iso(now-2*day)}],
    minister_config:{id:1,status:'open',prep_start_date:'2026-10-05'},
    minister_applications:[{id:'ma0',player_name:'Kara',player_id:'40000411',alliance:'BST',status:'approved',source:'public',speed_construction:30,speed_research:12,speed_training:20,speed_general:40,fire_crystal:1200,refined_fc:40,fc_shards:300,prefs:{vp1:[4,9],edu:[12]},created_at:iso(now-1*day)},{id:'ma1',player_name:'Nox',player_id:'40001233',alliance:'HUM',status:'pending',source:'public',speed_construction:37,speed_research:15,speed_training:55,speed_general:36,fire_crystal:1290,refined_fc:45,fc_shards:320,prefs:{vp1:[5,10],edu:[13]},created_at:iso(now-2*day)},{id:'ma2',player_name:'Vex',player_id:'40001096',alliance:'CHB',status:'pending',source:'public',speed_construction:44,speed_research:18,speed_training:8,speed_general:32,fire_crystal:1380,refined_fc:50,fc_shards:340,prefs:{vp1:[6,11],edu:[14]},created_at:iso(now-3*day)},{id:'ma3',player_name:'Lyra',player_id:'40000959',alliance:'FAM',status:'approved',source:'public',speed_construction:51,speed_research:21,speed_training:14,speed_general:28,fire_crystal:1470,refined_fc:55,fc_shards:360,prefs:{vp1:[7,12],edu:[15]},created_at:iso(now-4*day)},{id:'ma4',player_name:'Rook',player_id:'40000822',alliance:'DND',status:'rejected',source:'public',speed_construction:58,speed_research:24,speed_training:30,speed_general:24,fire_crystal:1560,refined_fc:60,fc_shards:380,prefs:{vp1:[8,13],edu:[16]},created_at:iso(now-5*day)}], minister_assignments:[{id:1,position:'vp1',slot:4,application_id:'ma0'},{id:2,position:'edu',slot:9,application_id:'ma3'}], player_troop_reports:[{id:'tr0',player_name:'Kara',player_id:'40000411',alliance:'BST',inf_tier:'T9',inf_fc:'FC5',lan_tier:'T10',lan_fc:'FC6',mar_tier:'T10',mar_fc:'FC5',source:'public',created_at:iso(now-1*day)},{id:'tr1',player_name:'Nox',player_id:'40001233',alliance:'HUM',inf_tier:'T10',inf_fc:'FC6',lan_tier:'T10',lan_fc:'FC7',mar_tier:'T11',mar_fc:'FC6',source:'public',created_at:iso(now-2*day)},{id:'tr2',player_name:'Vex',player_id:'40001096',alliance:'CHB',inf_tier:'T11',inf_fc:'FC7',lan_tier:'T10',lan_fc:'FC8',mar_tier:'T10',mar_fc:'FC7',source:'public',created_at:iso(now-3*day)},{id:'tr3',player_name:'Lyra',player_id:'40000959',alliance:'FAM',inf_tier:'T9',inf_fc:'FC8',lan_tier:'T10',lan_fc:'FC6',mar_tier:'T11',mar_fc:'FC8',source:'public',created_at:iso(now-4*day)},{id:'tr4',player_name:'Rook',player_id:'40000822',alliance:'DND',inf_tier:'T10',inf_fc:'FC5',lan_tier:'T10',lan_fc:'FC7',mar_tier:'T10',mar_fc:'FC9',source:'public',created_at:iso(now-5*day)}], rally_timer_presets:[],
    audit_log:[], client_errors:[],
    // 14 monthly SvS prep records, newest has 34 players (real list size).
    svs_prep_records:(function(){
      var out=[], pn=['Otto','Bob','Alice','Kara','Zed','Mira','Rook','Lyra','Vex','Nox','Tamsin','Iris','Ghost','Raven','Titan','Moth','Seo-yoon','Kraken','IceWolf','Luna','Bora','Layla','Ahab','Zeynep','Echo','Frost','Ember','Quill','Sable','Onyx','Wren','Juno','Pike','Ashe'];
      for(var i=0;i<14;i++){
        var d=new Date(Date.UTC(2026,9-i,5)), np=i===0?34:(i%3===0?3:10);
        out.push({id:'sp'+i,prep_date:d.toISOString().slice(0,10),opponent_state:i%4===3?null:2800+i*7,result:i%5===4?null:(i%3===1?'lost':'won'),
          alliances:AL.slice(0,i%2?5:9).map(function(a,k){ return {name:k===3&&i%2?'XYZ':a,score:Math.round(98765432/(k+1)+i*1234)}; }),
          players:pn.slice(0,np).map(function(n,k){ return {name:n,alliance:AL[(k+i)%9],score:Math.round(15432109/(k+1)+i*321)}; }),
          created_by:'Otto',updated_by:'Otto',created_at:iso(now-i*30*day),updated_at:iso(now-i*30*day)});
      }
      // Screenshots (rls-step36): sp0 has the max 5, sp1 has 2, mixed phone/landscape shapes.
      function sh(n,w,h){ return {path:'00000000-0000-4000-8000-00000000000'+n+'.webp',w:w,h:h}; }
      out[0].shots=[sh(1,1180,2560),sh(2,2560,1180),sh(3,1180,2560),sh(4,1180,2560),sh(5,2560,1440)];
      out[1].shots=[sh(6,1180,2560),sh(7,2560,1180)];
      return out;
    })()
  };
  window.__calls=[];
  function builder(table){
    var single=false;
    var b=new Proxy({},{get:function(t,k){
      if(k==='then') return function(res,rej){
        var d=DATA[table]; if(d===undefined) d=[];
        if(single&&Array.isArray(d)) d=d[0]||null;
        if(!single&&d&&!Array.isArray(d)) d=[d];
        return Promise.resolve({data:d,error:null}).then(res,rej);
      };
      return function(){ window.__calls.push(table+'.'+String(k)); if(k==='single'||k==='maybeSingle') single=true; return b; };
    }});
    return b;
  }
  var client={
    from:builder,
    rpc:function(n,a){ window.__calls.push('rpc.'+n); return Promise.resolve({data:n==='state_alliances'?AL.map(function(x){return{alliance:x,color:null};}):null,error:null}); },
    functions:{invoke:function(){ return Promise.resolve({data:null,error:null}); }},
    // Fake Storage: signed links are drawn SVG "screenshots" in the shape of the stored w/h.
    storage:{from:function(bucket){ return {
      createSignedUrls:function(paths){
        window.__calls.push('storage.sign.'+paths.length);
        var all=[].concat.apply([],(DATA.svs_prep_records||[]).map(function(r){ return r.shots||[]; }));
        return Promise.resolve({data:paths.map(function(p,i){
          var s=all.find(function(x){ return x.path===p; })||{w:1180,h:2560};
          var w=Math.round(s.w/10), h=Math.round(s.h/10), n=p.slice(-6,-5);
          var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#2a2116"/>'+
            '<rect x="8" y="8" width="'+(w-16)+'" height="22" rx="4" fill="#6f7d48"/>'+
            [0,1,2,3,4,5].map(function(k){ return '<rect x="8" y="'+(40+k*26)+'" width="'+(w-16)+'" height="18" rx="3" fill="#3d3122"/>'; }).join('')+
            '<text x="50%" y="'+(h-14)+'" fill="#e8d2a8" font-size="20" font-family="sans-serif" text-anchor="middle">#'+n+'</text></svg>';
          return {path:p,signedUrl:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),error:null};
        }),error:null});
      },
      upload:function(path,blob,o){
        window.__uploads=(window.__uploads||[]).concat([{bucket:bucket,path:path,size:blob.size,type:o&&o.contentType}]);
        if(window.__failUpload) return Promise.resolve({data:null,error:{message:'fake upload error'}});
        return Promise.resolve({data:{path:path},error:null});
      },
      remove:function(paths){ window.__removed=(window.__removed||[]).concat(paths); return Promise.resolve({data:[],error:null}); }
    }; }},
    channel:function(){ var c={on:function(){return c;},subscribe:function(){return c;}}; return c; },
    removeChannel:function(){}, removeAllChannels:function(){}
  };
  window.supabase={createClient:function(){ return client; }};
  // epoch 9999: always newer than the app's SESSION_EPOCH, so the fake session is never force-signed-out.
  if(!sessionStorage.getItem('noSession')) localStorage.setItem('wos-session',JSON.stringify({name:'Otto',token:'fake',epoch:9999}));
})();`;

// One screen = one screenshot. setup runs in the page; arg is [module, subTab].
function go([m, tab]){
  MODULE = m; PROFILE_OPEN = false;
  ROT_TAB='board'; PRES_TAB='board'; TR_TAB='list'; RULES_TAB='board';
  // Crazy Joe and War Teams were removed from 2901 on 2026-11-17; the state-next copy still has them.
  if(typeof CJ_TAB!=='undefined') CJ_TAB='board';
  if(typeof WAR_TAB!=='undefined') WAR_TAB='board';
  if(m==='adminpanel') ADMIN_TAB = tab || null;
  if(tab){ if(m==='rotation') ROT_TAB=tab; if(m==='presidency') PRES_TAB=tab; if(m==='transfer') TR_TAB=tab;
           if(m==='crazyjoe') CJ_TAB=tab; if(m==='warteam') WAR_TAB=tab; if(m==='rules') RULES_TAB=tab; }
  render(); window.scrollTo(0,0);
}
const list = [
  [null], ['rotation'], ['rotation','register'], ['rotation','admin'], ['rotation','history'],
  ['transfer'], ['transfer','admin'], ['rallytimer'],
  ['presidency'], ['presidency','history'], ['presidency','manage'],
  ['rules'], ['rules','admin'],
  ['adminpanel',''], ['adminpanel','players'], ['adminpanel','roles'], ['adminpanel','ministers'],
  ['adminpanel','troops'], ['adminpanel','logs']
];
const screens = list.map(a => ({
  name: a[0] ? a[0] + (a[1] !== undefined ? '-' + (a[1] || 'list') : '') : 'home',
  setup: go, arg: a
}));
screens.push({ name: 'profile', setup: () => { MODULE=null; PROFILE_OPEN=true; render(); window.scrollTo(0,0); } });

// Real clicks through the shell. Logs MODULE / ADMIN_TAB / transition class / large title.
async function flow(page, log, out){
  const st = async l => log.push(l + ': ' + await page.evaluate(() =>
    [MODULE, ADMIN_TAB, document.getElementById('app').className, (document.querySelector('.mod-large-title')||{}).textContent].join(' / ')));
  await page.evaluate(() => { PROFILE_OPEN=false; MODULE=null; render(); window.scrollTo(0,0); });
  // Desktop (>=1024px) has a side rail instead of back-to-Home buttons and the tab bar.
  const desk = await page.evaluate(() => document.body.classList.contains('has-rail'));
  const goHome = () => page.click(desk ? '[data-rail="home"]' : '#backHome');
  await page.click('#goRot'); await st('home -> rotation');
  await page.click('.nav-btn[data-tab="history"]'); await st('rotation history tab');
  await goHome(); await st('back home');
  await page.click(desk ? '[data-rail="admin"]' : '#goAdmin'); await st('admin list');
  await page.click('.row[data-tab="roles"]'); await st('admin roles');
  await page.click('#backHome'); await st('back to admin list');
  await goHome(); await st('back home');
  await page.click('#goRules'); await page.click('.rules-topic-card'); await st('rules topic opened: ' + await page.$$eval('.rules-detail', x => x.length));
  await goHome();
  await page.click('#goPresidency'); await page.click('#guideBtn'); await page.waitForTimeout(450);
  await page.screenshot({ path: out + '/flow-guide-sheet.png' });
  await st('guide sheet open: ' + await page.$$eval('.modal-overlay', x => x.length));
  await page.keyboard.press('Escape');
}

// Signed-out screen.
async function loggedOut(page, url, out){
  await page.evaluate(() => { sessionStorage.setItem('noSession','1'); localStorage.removeItem('wos-session'); });
  await page.goto(url); await page.waitForTimeout(1200);
  await page.screenshot({ path: out + '/auth.png' });
}

module.exports = {
  page: 'file:///C:/Users/dark/Desktop/AI%20Workspace/projects/state2901/index.html',
  initScript, screens, flow, loggedOut
};
