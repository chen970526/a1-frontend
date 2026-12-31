// Manhattan wall extraction JS port of manhattan_walls.py (config-driven).
// Input map {w,h,res,ox,oy,data[]}; output {walls,doorways,theta0_deg}
function extractManhattan(m, cfgIn) {
  var cfg = Object.assign({occ_thresh:55,occ_adaptive_frac:0.62,occ_thresh_floor:49,min_neighbors:3,theta_search_deg:20,theta_step_deg:0.5,merge_radius_m:0.2,bridge_gap_m:0.25,doorway_min_m:0.6,doorway_max_m:1.1,min_wall_len_m:0.35,snap_dist_m:0.3,max_walls:200}, cfgIn || {});
  var w=m.w,h=m.h,res=m.res,ox=m.ox,oy=m.oy,data=m.data;
  if(!w||!h||!data||!data.length) return {walls:[],doorways:[],theta0_deg:0};
  var mx=-1e9; for(var i=0;i<data.length;i++) if(data[i]>mx)mx=data[i];
  var thr=Math.max(cfg.occ_thresh_floor,Math.min(cfg.occ_thresh,cfg.occ_adaptive_frac*mx));
  var occ=new Uint8Array(w*h);
  for(var y=0;y<h;y++)for(var x=0;x<w;x++){var k=y*w+x;if(data[k]<=thr)continue;var cnt=0;
    for(var dy=-1;dy<=1;dy++)for(var dx=-1;dx<=1;dx++){var xx=x+dx,yy=y+dy;if(xx>=0&&xx<w&&yy>=0&&yy<h&&data[yy*w+xx]>thr)cnt++}
    if(cnt>=cfg.min_neighbors)occ[k]=1}
  var pts=[];
  for(var y2=0;y2<h;y2++)for(var x2=0;x2<w;x2++)if(occ[y2*w+x2])pts.push([(x2+0.5)*res,(y2+0.5)*res]);
  if(pts.length<50)return{walls:[],doorways:[],theta0_deg:0};
  function score(th){var c=Math.cos(th),s=Math.sin(th),sc=0;
    for(var ax=0;ax<2;ax++){var bins={};for(var i=0;i<pts.length;i+=Math.max(1,Math.floor(pts.length/4000))){
      var v=ax===0?pts[i][0]*c+pts[i][1]*s:-pts[i][0]*s+pts[i][1]*c;var b=Math.floor(v/res);bins[b]=(bins[b]||0)+1}
      for(var b2 in bins)sc+=bins[b2]*bins[b2]}return sc}
  var best=0,bs=-1,steps=Math.floor(2*cfg.theta_search_deg/cfg.theta_step_deg);
  for(var i2=0;i2<steps;i2++){var th=(-cfg.theta_search_deg+i2*cfg.theta_step_deg)*Math.PI/180;var sc=score(th);if(sc>bs){bs=sc;best=th}}
  for(var d=-cfg.theta_step_deg;d<=cfg.theta_step_deg+1e-9;d+=0.1){var th2=best+d*Math.PI/180;var sc2=score(th2);if(sc2>bs){bs=sc2;best=th2}}
  var th=best,c=Math.cos(-th),s=Math.sin(-th),rot=pts.map(function(p){return[p[0]*c-p[1]*s,p[0]*s+p[1]*c]});
  var minx=1e9,miny=1e9;rot.forEach(function(p){minx=Math.min(minx,p[0]);miny=Math.min(miny,p[1])});
  var cells=new Set(),maxgx=0,maxgy=0;
  rot.forEach(function(p){var gx=Math.floor((p[0]-minx)/res),gy=Math.floor((p[1]-miny)/res);cells.add(gy+','+gx);maxgx=Math.max(maxgx,gx);maxgy=Math.max(maxgy,gy)});
  function runsAxis(transpose){
    var bridge=Math.max(1,Math.round(cfg.bridge_gap_m/res)),minCells=cfg.min_wall_len_m/res,raw=[];
    var rows={};
    cells.forEach(function(key){var p=key.split(',').map(Number);var r=transpose?p[1]:p[0],col=transpose?p[0]:p[1];(rows[r]=rows[r]||[]).push(col)});
    Object.keys(rows).forEach(function(r){var xs=rows[r].sort(function(a,b){return a-b}),start=0;
      for(var i=1;i<=xs.length;i++){if(i===xs.length||xs[i]-xs[i-1]>bridge+1){var lo=xs[start],hi=xs[i-1],n=i-start;
        if(hi-lo+1>=minCells&&n>=0.4*(hi-lo+1))raw.push([Number(r),lo,hi,n]);start=i}}});
    raw.sort(function(a,b){return a[0]-b[0]||a[1]-b[1]});
    var mergeRows=Math.max(1,Math.round(cfg.merge_radius_m/res)),used=raw.map(function(){return false}),out=[];
    for(var i=0;i<raw.length;i++){if(used[i])continue;var grp=[raw[i]];used[i]=true;var changed=true;
      while(changed){changed=false;var lo=Math.min.apply(null,grp.map(function(g){return g[1]})),hi=Math.max.apply(null,grp.map(function(g){return g[2]}));
        var tot0=grp.reduce(function(a,g){return a+g[3]},0),cy=grp.reduce(function(a,g){return a+g[0]*g[3]},0)/tot0;
        for(var j=0;j<raw.length;j++){if(used[j]||Math.abs(raw[j][0]-cy)>mergeRows)continue;
          var ov=Math.min(hi,raw[j][2])-Math.max(lo,raw[j][1]);
          if(ov>0.3*Math.min(hi-lo,raw[j][2]-raw[j][1])){grp.push(raw[j]);used[j]=true;changed=true}}}
      var tot=grp.reduce(function(a,g){return a+g[3]},0),cy2=grp.reduce(function(a,g){return a+g[0]*g[3]},0)/tot;
      var lo2=Math.min.apply(null,grp.map(function(g){return g[1]})),hi2=Math.max.apply(null,grp.map(function(g){return g[2]}));
      if((hi2-lo2+1)*res>=cfg.min_wall_len_m)out.push([(cy2+0.5)*res,lo2*res,(hi2+1)*res,tot])}
    return out}
  var segs=[];
  runsAxis(false).forEach(function(r){segs.push([minx+r[1],miny+r[0],minx+r[2],miny+r[0],true])});
  runsAxis(true).forEach(function(r){segs.push([minx+r[0],miny+r[1],minx+r[0],miny+r[2],false])});
  var doorways=[];
  [true,false].forEach(function(hf){var same=segs.filter(function(g){return g[4]===hf}).sort(function(a,b){return hf?(a[1]-b[1]||a[0]-b[0]):(a[0]-b[0]||a[1]-b[1])});
    for(var i=0;i+1<same.length;i++){var a=same[i],b=same[i+1];var fa=hf?a[1]:a[0],fb=hf?b[1]:b[0];var gap=hf?b[0]-a[2]:b[1]-a[3];
      if(Math.abs(fa-fb)<=cfg.merge_radius_m&&gap>=cfg.doorway_min_m&&gap<=cfg.doorway_max_m)
        doorways.push(hf?[a[2],a[1],b[0],b[1]]:[a[0],a[3],b[0],b[1]])}});
  var snap=cfg.snap_dist_m;
  segs.forEach(function(g){segs.forEach(function(o){if(g[4]===o[4])return;
    var ix=g[4]?o[0]:g[0],iy=g[4]?g[1]:o[1];var along=g[4]?ix:iy,lo=g[4]?g[0]:g[1],hi=g[4]?g[2]:g[3];
    var olo=g[4]?o[1]:o[0],ohi=g[4]?o[3]:o[2],cross=g[4]?iy:ix;
    if(!(olo-snap<=cross&&cross<=ohi+snap))return;
    if(lo-snap<=along&&along<lo){if(g[4])g[0]=ix;else g[1]=iy}
    else if(hi<along&&along<=hi+snap){if(g[4])g[2]=ix;else g[3]=iy}})});
  segs=segs.filter(function(g){return Math.hypot(g[2]-g[0],g[3]-g[1])>=cfg.min_wall_len_m});
  segs.sort(function(a,b){return Math.hypot(b[2]-b[0],b[3]-b[1])-Math.hypot(a[2]-a[0],a[3]-a[1])});
  var c2=Math.cos(th),s2=Math.sin(th);
  function back(x,y){return[Math.round((ox+x*c2-y*s2)*1000)/1000,Math.round((oy+x*s2+y*c2)*1000)/1000]}
  return{walls:segs.slice(0,cfg.max_walls).map(function(g){return back(g[0],g[1]).concat(back(g[2],g[3]))}),
    doorways:doorways.map(function(d){return back(d[0],d[1]).concat(back(d[2],d[3]))}),
    theta0_deg:Math.round(th*180/Math.PI*100)/100};
}
export { extractManhattan };
