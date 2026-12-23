// 主要洋流示意路径（地理教学常用格局）。坐标为 [经度, 纬度]，路径经球面插值平滑；
// 流向与暖/寒性质按通行教材格局绘制，不代表某一时刻的实测流速场。
// type: warm=暖流 cold=寒流 neutral=中性/风漂流；speed 仅用于动画快慢与线宽分级。
window.CURRENTS = [
 {name:"黑潮",en:"Kuroshio",type:"warm",speed:3,desc:"源于北赤道暖流，沿菲律宾东岸、台湾东侧与日本南岸北上，增温增湿作用显著。",path:[[122,18],[123,23],[127,27],[131,31],[134,33],[138,34],[141,35],[144,37],[148,39]]},
 {name:"对马暖流",en:"Tsushima Current",type:"warm",speed:1.6,desc:"黑潮分支，经对马海峡进入日本海。",path:[[128,31],[129.5,33],[130.5,35],[132,37],[135,39],[138,41]]},
 {name:"亲潮（千岛寒流）",en:"Oyashio",type:"cold",speed:1.8,desc:"自白令海沿千岛群岛南下，与黑潮在北海道以东交汇，形成著名渔场。",path:[[162,58],[157,52],[152,46],[147,42],[143,39],[141,36]]},
 {name:"北太平洋暖流",en:"North Pacific Drift",type:"neutral",speed:1.4,desc:"西风漂流在北太平洋的延续，自西向东横贯大洋。",path:[[148,40],[160,42],[175,44],[-170,45],[-155,46],[-140,47],[-128,47]]},
 {name:"阿拉斯加暖流",en:"Alaska Current",type:"warm",speed:1.4,desc:"北太平洋暖流北上分支，沿阿拉斯加湾沿岸流动。",path:[[-140,47],[-145,52],[-150,57],[-155,59],[-162,58]]},
 {name:"加利福尼亚寒流",en:"California Current",type:"cold",speed:1.5,desc:"沿北美西岸南下，带来凉爽干燥的沿岸气候与上升流渔场。",path:[[-128,46],[-126,40],[-123,34],[-119,28],[-114,23]]},
 {name:"北赤道暖流（太平洋）",en:"North Equatorial Current",type:"warm",speed:1.7,desc:"东北信风驱动，自东向西横贯热带太平洋，是黑潮的水源。",path:[[-105,14],[-125,15],[-145,16],[-165,17],[178,18],[160,18],[140,18],[126,18]]},
 {name:"赤道逆流（太平洋）",en:"Equatorial Countercurrent",type:"warm",speed:1.2,desc:"位于南北赤道暖流之间，自西向东回流。",path:[[150,6],[170,6],[-170,6],[-145,6],[-120,7],[-100,8]]},
 {name:"南赤道暖流（太平洋）",en:"South Equatorial Current",type:"warm",speed:1.7,desc:"东南信风驱动，自东向西流向澳大利亚东岸与新几内亚。",path:[[-82,-6],[-105,-8],[-130,-10],[-155,-12],[178,-14],[162,-16],[150,-18]]},
 {name:"东澳大利亚暖流",en:"East Australian Current",type:"warm",speed:2,desc:"沿澳大利亚东岸南下。",path:[[153,-24],[154,-29],[153,-34],[150,-38],[147,-41]]},
 {name:"秘鲁寒流（洪堡寒流）",en:"Peru / Humboldt Current",type:"cold",speed:1.8,desc:"沿南美西岸北上，上升流带来丰富渔业资源，也使沿岸气候干凉。",path:[[-74,-45],[-73,-36],[-72,-27],[-74,-18],[-79,-9],[-83,-3]]},
 {name:"墨西哥湾暖流",en:"Gulf Stream",type:"warm",speed:3.2,desc:"世界最强的暖流之一，源于墨西哥湾，沿北美东岸北上后转向大西洋。",path:[[-86,23],[-81,25],[-79,28],[-76,33],[-72,37],[-66,40],[-58,41],[-50,42]]},
 {name:"北大西洋暖流",en:"North Atlantic Drift",type:"warm",speed:2,desc:"湾流延续，横贯大西洋，使西欧气候显著温和湿润。",path:[[-50,42],[-40,46],[-30,50],[-20,55],[-12,59],[-5,62]]},
 {name:"挪威暖流",en:"Norwegian Current",type:"warm",speed:1.5,desc:"北大西洋暖流分支，沿挪威沿岸北上，港口终年不冻。",path:[[-5,62],[2,65],[8,68],[14,70],[20,71],[28,71]]},
 {name:"拉布拉多寒流",en:"Labrador Current",type:"cold",speed:1.7,desc:"沿拉布拉多半岛南下，与湾流交汇处多海雾、渔业资源丰富。",path:[[-56,58],[-54,53],[-52,48],[-50,44],[-48,41]]},
 {name:"东格陵兰寒流",en:"East Greenland Current",type:"cold",speed:1.4,desc:"沿格陵兰东岸南下，携带海冰。",path:[[-18,76],[-22,71],[-28,66],[-34,61],[-40,58]]},
 {name:"加那利寒流",en:"Canary Current",type:"cold",speed:1.4,desc:"沿西北非沿岸南下，与撒哈拉沿岸干燥气候相关。",path:[[-12,36],[-15,30],[-18,24],[-20,18],[-22,14]]},
 {name:"北赤道暖流（大西洋）",en:"North Equatorial Current",type:"warm",speed:1.6,desc:"东北信风驱动，自东向西流向加勒比海。",path:[[-22,14],[-32,15],[-43,16],[-54,17],[-63,18]]},
 {name:"巴西暖流",en:"Brazil Current",type:"warm",speed:2,desc:"沿南美东岸南下。",path:[[-40,-18],[-42,-24],[-46,-30],[-50,-36],[-54,-41]]},
 {name:"福克兰寒流",en:"Falkland / Malvinas Current",type:"cold",speed:1.6,desc:"沿阿根廷沿岸北上，与巴西暖流交汇。",path:[[-58,-52],[-56,-47],[-54,-42],[-52,-38]]},
 {name:"本格拉寒流",en:"Benguela Current",type:"cold",speed:1.6,desc:"沿非洲西南岸北上，上升流显著，沿岸多雾干旱。",path:[[14,-35],[12,-29],[11,-23],[12,-17],[13,-12]]},
 {name:"南赤道暖流（大西洋）",en:"South Equatorial Current",type:"warm",speed:1.6,desc:"东南信风驱动，自东向西流向巴西。",path:[[8,-8],[-5,-10],[-18,-12],[-30,-14],[-38,-16]]},
 {name:"厄加勒斯暖流",en:"Agulhas Current",type:"warm",speed:2.6,desc:"沿非洲东南岸南下，是南印度洋最强的西边界流。",path:[[36,-24],[35,-29],[33,-34],[29,-38],[24,-40]]},
 {name:"莫桑比克暖流",en:"Mozambique Current",type:"warm",speed:1.8,desc:"经莫桑比克海峡南下，汇入厄加勒斯暖流。",path:[[42,-12],[41,-17],[39,-22],[36,-26]]},
 {name:"索马里寒流（夏季）",en:"Somali Current",type:"cold",speed:2,desc:"夏季西南季风驱动沿索马里沿岸北上并产生强上升流；冬季流向逆转，是季风洋流的典型例子。",path:[[48,-4],[50,1],[52,6],[55,10],[58,14],[60,18]]},
 {name:"西澳大利亚寒流",en:"West Australian Current",type:"cold",speed:1.3,desc:"沿澳大利亚西岸北上，性质偏冷。",path:[[110,-36],[110,-30],[111,-24],[113,-18]]},
 {name:"南赤道暖流（印度洋）",en:"South Equatorial Current",type:"warm",speed:1.6,desc:"东南信风驱动，自东向西横贯热带印度洋。",path:[[105,-12],[92,-13],[79,-14],[66,-15],[54,-16],[45,-17]]},
 {name:"西风漂流（南极绕极流）",en:"Antarctic Circumpolar Current",type:"cold",speed:2.2,desc:"西风驱动，环绕南极洲自西向东流动，是全球流量最大的洋流。",path:[[-180,-52],[-150,-54],[-120,-55],[-90,-54],[-60,-52],[-30,-50],[0,-49],[30,-48],[60,-49],[90,-50],[120,-52],[150,-54],[180,-52]]}
];
window.PLACE_LABELS = [
 {name:"太平洋",lon:-155,lat:2,kind:"ocean"},{name:"大西洋",lon:-28,lat:8,kind:"ocean"},
 {name:"印度洋",lon:78,lat:-22,kind:"ocean"},{name:"北冰洋",lon:95,lat:82,kind:"ocean"},
 {name:"南大洋",lon:120,lat:-63,kind:"ocean"},
 {name:"亚洲",lon:88,lat:46,kind:"land"},{name:"欧洲",lon:18,lat:52,kind:"land"},
 {name:"非洲",lon:19,lat:6,kind:"land"},{name:"北美洲",lon:-103,lat:46,kind:"land"},
 {name:"南美洲",lon:-60,lat:-16,kind:"land"},{name:"大洋洲",lon:134,lat:-26,kind:"land"},
 {name:"南极洲",lon:30,lat:-84,kind:"land"}
];
