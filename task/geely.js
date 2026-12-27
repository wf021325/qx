/*
吉利汽车签到
测试Quantumult-X，nodejs，其他自测
2024-06-22
2024-08-28
签到风控升级处理，请重新获取cookie,青龙也增加了一个参数
2025-07-05
修复签到
2026-12-24 签到新增前置任务「内容点赞」，脚本在签到前自动点赞社区帖子，签到提示"请先完成内容点赞后再签到"时自动补点赞并重试

获取Cookie方法 ，QX开重写，进入【吉利汽车】

======调试区|忽略======
# ^https?:\/\/app\.geely\.com\/my\/getActionPost$ url script-response-body http://192.168.2.170:8080/geely.js
======调试区|忽略======

====================================
[rewrite_local]
^https?:\/\/app\.geely\.com\/my\/getActionPost$ url script-response-body https://raw.githubusercontent.com/wf021325/qx/master/task/geely.js

[task_local]
1 0 * * * https://raw.githubusercontent.com/wf021325/qx/master/task/geely.js, tag= 吉利汽车签到, enabled=true

[mitm]
hostname = app.geely.com
====================================

# 青龙环境变量     geely_val={"token":"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx","devicesn":"XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX"}
 */

const $ = new Env("吉利汽车签到");
const _key = 'geely_val';
const CK_Val = $.toObj(getEnv(_key));
//$.log($.toStr(CK_Val))
$.is_debug ='true--';
$.messages = [];

// ===== 签到前置任务：内容点赞 =====
const likeCfg = $.toObj(getEnv('geely_like')) || {};
// 把 appVersion 伪装成 3.44.9，点赞/签到即走直连域名的旧风控分支
// 可用 geely_like_ver 覆盖(若日后该旧分支被关掉,可试更低的版本号)
const RISK_VER = String(likeCfg.ver || getEnv('geely_like_ver') || '3.44.9');
// 默认使用/risk 接口;其余仅作诊断候选,可用 geely_like_api=0/1/2 切换
const LIKE_APIS = [
    'https://app.geely.com/api/v2/like/likeOrDisLike/risk',
    'https://app.geely.com/api/v1/community/like/likeOrDisLike',
    'https://app.geely.com/api/v2/like/likeOrDisLike'
];
const LIKE_CID = 'BLqo2nmmoPgGuJtFDWlUjRI2b1b';
const LIKE_SALT = "0]3K@'9MK+6Jf";

async function getCk() {
    if ($request && $request.method != 'OPTIONS') {
        const head = ObjectKeys2LowerCase($request.headers);
        const token = head['token'];
        const devicesn = head['devicesn'];
        if (token && devicesn) {
            const ckVal = $.toStr({token, devicesn});
            $.setdata(ckVal, _key);
            $.msg($.name, '获取ck成功🎉', ckVal);
        } else {
            $.msg($.name, '', '❌获取ck失败');
        }
    }
}

async function main() {
    if (CK_Val) {
        const {token, devicesn} = CK_Val;
        if (token && !devicesn) {
            $.msg($.name, '', '❌❌App升级，请重新更新ck🎉🎉');
            return;
        }
        $.token = token;
        $.devicesn = devicesn;
    } else {
        $.msg($.name, '', '❌请先获取ck🎉');
        return;
    }
    $.appversion = $.toObj((await $.http.get(`https://itunes.apple.com/cn/lookup?id=1518762715`))?.body)?.results[0]?.version;
    $.appversion = $.appversion ? $.appversion : "3.25.0";
    $.log(`最新版本号：${$.appversion}`);

    // 优先签到：只有明确提示"需先点赞"时才补点赞,并重试签到
    // 已签到/签到成功都不再发点赞请求,避免多余的请求
    let sign = await signIn();
    if (String(sign?.code || '').includes('token') || /登录|失效/.test(sign?.message || '')) {
        pushMsg(signText(sign));
        return;
    }// 签到错误停止运行
    if (String(sign?.code) !== 'success' && /点赞/.test(sign?.message || '')) {
        $.log(`签到被拦截：${sign.message}，先完成内容点赞再重试签到`);
        await likeContent();
        sign = await signIn();
    }
    if (/点赞/.test(sign?.message || '')) {
        $.log(`提示：点赞后签到仍被拦，当前风控版本 ${RISK_VER}；可试 geely_like_ver 调低版本，或 geely_like_api=0/1/2 换接口`);
    }
    pushMsg(signText(sign));
    if (String(sign?.code || '').includes('token')) return;
    await getSignMsg();
    await summary();
}

function signText(sign) {
    const msg = sign?.message || '无响应';
    if (String(sign?.code) === 'success') return '签到：✅签到成功';
    if (/token|登录|失效/i.test(String(sign?.code || '') + msg)) return '签到：❌登录已失效，请重新获取ck';
    if (/已签到|重复操作/.test(msg)) return '签到：⚠️今日已签到，无需重复操作';
    if (/点赞/.test(msg)) return '签到：⚠️需要先点赞内容';
    if (/频繁/.test(msg)) return '签到：⚠️操作太频繁，稍后再试';
    return `签到：${msg}`;
}

// 签到
async function signIn() {
    url = `https://app.geely.com/api/v1/userSign/sign/risk`;
    ts = Math.floor((new Date).getTime() / 1000);
    body = `{"cId":"BLqo2nmmoPgGuJtFDWlUjRI2b1b","ts":"${ts}"}`
    sign = `cId=BLqo2nmmoPgGuJtFDWlUjRI2b1b&ts=${ts}0]3K@'9MK+6Jf`
    sign = CryptoJS.MD5(sign).toString();
/*    sweet_security_info = {
        "appVersion": $.appversion ,
        "channel": "ios%E5%AE%98%E6%96%B9",
        "deviceUUID": $.devicesn,
        "brand": "Apple",
        "osVersion": "17.6.1",
        "networkType": "NETWORK_WIFI",//
        "battery": "100",//电量
        "os": "iOS",
        "isCharging": "4",//充电
        "isSetProxy": "false",//设置代理
        "isLBSEnabled": "false",//LBS
        "ip": "192.168.1.1",
        "platform": "ios",
        "geelyDeviceId": $.devicesn,
        "screenResolution": "1290 * 2796",//分辨率
        "os_version": "17.6.1",
        "model": "iPhone 15 Pro Max",
        "isUsingVpn": "flase",//VPN
        "isJailbreak": "false"//越狱
    };*/
    sweet_security_info = {
        appVersion: RISK_VER,
        deviceUUID: $.devicesn,
        geelyDeviceId: $.devicesn
    }
    headers = {
        "X-Data-Sign": sign,
        appVersion: RISK_VER,
        deviceSN: $.devicesn,
        sweet_security_info: $.toStr(sweet_security_info),
        token: $.token,
        platform: "iOS",
        "User-Agent": `GLMainProject/${RISK_VER} (iPhone; iOS 17.6.1; Scale/2.00)`,
        "Content-Type": "application/json",
        "useToken": '1',
        "gl_app_version": RISK_VER,
        ...(likeCfg.userId || getEnv('geely_like_user_id') ? {"gl_user_id": String(likeCfg.userId || getEnv('geely_like_user_id'))} : {}),
    };
    const rest = {url, body, headers}
    let {code, data, message} = (await httpRequest(rest)) || {};
    return {code, message};//{"code":"fail","message":"您已签到,请勿重复操作!"}
}

// ==================== 内容点赞(签到前置任务) ====================
// 与签到风控同一套签名：参数按 key 字典序拼接 + salt 后取 MD5，放入 X-Data-Sign
function makeLikeSign(params) {
    const ts = String(Math.floor((new Date).getTime() / 1000));// 抓包中 ts 为字符串
    const p = {...params, ts, cId: LIKE_CID};
    const str = Object.keys(p).sort().map(k => `${k}=${p[k]}`).join('&') + LIKE_SALT;
    return {params: p, sign: CryptoJS.MD5(str).toString()};
}

function baseHeaders() {
    return {
        appVersion: RISK_VER,
        deviceSN: $.devicesn,
        token: $.token,
        platform: "iOS",
        "User-Agent": `GLMainProject/${RISK_VER} (iPhone; iOS 17.6.1; Scale/2.00)`,
        "Content-Type": "application/json",
    };
}

// 抓包里的完整设备指纹，风控会校验
function securityInfo() {
    return {
        appVersion: RISK_VER,
        channel: 'ios%E5%AE%98%E6%96%B9',
        deviceUUID: $.devicesn,
        brand: 'Apple',
        osVersion: '17.6.1',
        networkType: 'NETWORK_WIFI',
        battery: '100',
        os: 'iOS',
        isCharging: '4',
        isSetProxy: 'false',
        isLBSEnabled: 'false',
        ip: '192.168.1.1',
        platform: 'ios',
        geelyDeviceId: $.devicesn,
        screenResolution: '1290 * 2796',
        os_version: '17.6.1',
        model: 'iPhone 15 Pro Max',
        isUsingVpn: 'false',
        isJailbreak: 'false'
    };
}

// 对齐抓包里的业务请求头;appVersion 用 RISK_VER 走低版本直连风控分支,无需 X-Ca-* 网关签名
function likeHeaders(sign) {
    const userId = likeCfg.userId || getEnv('geely_like_user_id');
    const txCookie = likeCfg.txCookie || getEnv('geely_like_txcookie');
    return {
        ...baseHeaders(),
        "X-Data-Sign": sign,
        "Accept": 'application/json',
        "Content-Type": 'application/json; charset=UTF-8',
        "useToken": '1',
        "gl_app_version": RISK_VER,
        "gl_app_build": '40000133',
        "gl_dev_id": $.devicesn,
        "gl_dev_brand": 'Apple',
        "gl_dev_platform": 'iOS',
        "gl_os_version": '17.6.1',
        "gl_dev_model": 'iPhone 15 Pro Max',
        sweet_security_info: $.toStr(securityInfo()),
        ...(userId ? {"gl_user_id": String(userId)} : {}),
        ...(txCookie ? {"txCookie": String(txCookie)} : {}),
    };
}

// 从列表接口返回体中提取内容ID(最多取前 3 条,实际只用最新 1 条)
function extractPosts(resp) {
    const posts = [];
    const seen = new Set();
    function walk(node, depth) {
        if (!node || typeof node !== 'object' || depth > 7 || posts.length >= 3) return;
        if (Array.isArray(node)) {
            for (const item of node) {
                if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
                const id = item.contentId || item.topicContentId || item.id || item.topicId || item.postId;
                if (id != null && String(id).length >= 6 && !seen.has(String(id))) {
                    seen.add(String(id));
                    posts.push({
                        id: String(id),
                        sourceType: item.sourceType || item.contentType || null,
                        likeFlag: item.likeFlag === true || item.isLike === true
                    });
                }
                walk(item, depth + 1);
            }
            return;
        }
        for (const k of ['list', 'records', 'dataList', 'rows', 'contentList', 'topics', 'items', 'data', 'result']) {
            if (node[k] && typeof node[k] === 'object') walk(node[k], depth + 1);
        }
    }
    walk(resp?.data || resp, 0);
    return posts;
}

// 只取「最新」板块最新的一条内容(抓包同款 plateContentWithoutUser, channelId=1)
async function getPostList() {
    const PLATE_BODY = '{\n  "channelId" : "1",\n  "pageNum" : 1,\n  "pageSize" : 20\n}';
    const r = await httpRequest({url: 'https://app.geely.com/api/v1/community/channel/plateContentWithoutUser', body: PLATE_BODY, headers: baseHeaders()});
    const posts = [];
    for (const p of r?.data?.list || []) {
        for (const c of p?.plateContent || []) {
            if (!c?.id || !/^\d{15,20}$/.test(String(c.id))) continue;
            // 只取 plateType=5 且带 isLike/likeNum 的真实动态;
            // plateType=6 的老ID(queryDetail 返回 isDeleted=true)与 banner/运营位点赞都会报"动态不存在"
            if (p.plateType !== 5) continue;
            if (!('isLike' in c) && !('likeNum' in c)) continue;
            posts.push({id: String(c.id), sourceType: null, likeFlag: c.isLike === true});
        }
    }
    if (posts.length) {
        posts.sort((a, b) => b.id.localeCompare(a.id));// 雪花ID越大越新
        $.log(`内容列表：plateContentWithoutUser 可点赞动态 ${posts.length} 条，最新 ${posts[0].id}`);
        return posts.slice(0, 12);// 只发 1 个点赞请求;多留几条供挑"未点赞"的动态
    }
    // 兜底:H5 列表接口
    const candidates = [
        {url: 'https://app.geely.com/api/v2/topicContent/queryByCircleOrTopic', body: {pageSize: 3, pageNum: 1, circleId: '0'}},
        {url: 'https://app.geely.com/api/v1/community/topicContent/queryPage', body: {pageSize: 3, pageNum: 1, auditStatus: 3}},
        {url: 'https://app.geely.com/api/v1/community/topic/queryPage', body: {pageSize: 3, pageNum: 1}}
    ];
    for (const c of candidates) {
        const rr = await httpRequest({url: c.url, body: $.toStr(c.body), headers: baseHeaders()});
        const ps = extractPosts(rr);
        if (ps.length) {
            $.log(`内容列表：${c.url.split('/').pop()} H5最新帖子 ${ps[0].id}`);
            return ps.slice(0, 1);
        }
    }
    return [];
}

// 每次只发一个请求(点赞是开关式，连发两个会把刚点的赞取消)
async function doLike(post, sourceType, apiPath = LIKE_APIS[0]) {
    const {params: p, sign} = makeLikeSign({
        flag: false,// 抓包: 布尔 false
        sourceId: String(post.id),
        sourceType: String(sourceType)// 抓包: 字符串 "2"
    });
    const body = $.toStr(p);
    const headers = likeHeaders(sign);
    // 抓包里 Content-MD5 为 body 的 MD5 base64,低版本风控分支会用到
    headers["Content-MD5"] = CryptoJS.enc.Base64.stringify(CryptoJS.MD5(body));
    return await httpRequest({url: apiPath, body, headers});
}

// 列表里的 isLike 是缓存值不准,用详情接口读真实点赞状态,只挑未赞的动态(否则 flag:false 会变成取消赞)
async function pickLikeablePost(posts) {
    for (const p of posts) {
        const r = await httpRequest({url: `https://app.geely.com/api/v2/topicContent/queryDetail?id=${p.id}`, headers: baseHeaders()});
        const d = r?.data;
        // 详情未回显 id 或已删除 = 无效动态(圈子/运营位),点赞会返回"动态不存在",跳过
        if (!d || String(d.id) !== String(p.id) || d.isDeleted === true) {
            $.log(`内容 ${p.id} 非有效动态，跳过`);
            continue;
        }
        if (d.likeFlag === false) return p;
        if (d.likeFlag === true) $.log(`内容 ${p.id} 已点赞，跳过`);
    }
    return posts[0];// 详情都查不到时兜底用最新一条
}

// 完成「内容点赞」任务：默认只点赞「最新」板块最新的一条未赞动态，只发一个点赞请求
async function likeContent() {
    // appVersion 伪装 3.44.9 后,该请求走 app.geely.com 旧风控分支
    const disabled = likeCfg.disable === true || likeCfg.disable === 'true' || String(getEnv('geely_like_disable') || '') === '1';
    if (disabled) {
        $.log('内容点赞：已按配置跳过(geely_like_disable=1)');
        return false;
    }
    const customId = likeCfg.sourceId || getEnv('geely_like_id');
    let post;
    if (customId) {
        post = {id: String(customId), likeFlag: false};
    } else {
        if (!$.postList?.length) $.postList = await getPostList();
        post = await pickLikeablePost($.postList);// 按真实 likeFlag 选未赞的动态
    }
    if (!post) {
        pushMsg('内容点赞：❌未获取到帖子ID，请抓包点赞请求后设置 geely_like_id=sourceId');
        return false;
    }
    const customType = likeCfg.sourceType || getEnv('geely_like_type');
    let st = Number(customType || 2);// 抓包实测点赞请求 sourceType=2
    if (!st || isNaN(st)) st = 2;
    // geely_like_api=0/1/2 手动切换接口做诊断(默认 0=v1 社区业务接口)
    let ai = Number(likeCfg.api ?? getEnv('geely_like_api') ?? 0);
    if (isNaN(ai) || ai < 0 || ai >= LIKE_APIS.length) ai = 0;
    const api = LIKE_APIS[ai];
    $.log(`点赞请求[${ai}]：${api.replace('https://app.geely.com', '')} 帖子 ${post.id}`);
    const r = await doLike(post, st, api);
    // 打印服务端原始响应：判断是"通用成功"(任务未记录)还是真正写入点赞记录,下次排障看这里
    $.log(`点赞响应：${$.toStr(r)}`);
    const msg = r?.message || r?.code || '无响应';
    if (r?.code === 'success' || /成功/.test(msg)) {
        pushMsg('内容点赞：✅成功');
        return true;
    }
    pushMsg(`内容点赞：❌${msg}，可抓包后设置 geely_like_id / geely_like_type`);
    return false;
}

// 累计签到
async function getSignMsg() {
    url = `https://app.geely.com/api/v1/userSign/getSignMsg`;
    const _Date = new Date();
    body = `{"year":"${_Date.getFullYear()}","month":"${_Date.getMonth() + 1}"}`;
    headers = {
        token: $.token,
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/ios/geelyApp",
    };
    const rest = {url, body, headers}
    let {code, data, message} = await httpRequest(rest);
    let _msg;
    _msg = (code == 'success') ? `累计签到：${data?.continuousSignDay}天` : '';
    pushMsg(_msg);
}
//能量体
async function summary() {
    url = `https://app.geely.com/api/v1/growthSystem/energyBody/summary`;
    headers = {
        appVersion: $.appversion,
        deviceSN: $.devicesn,
        token: $.token ,
        platform: "iOS",
        "User-Agent": `GLMainProject/${$.appversion} (iPhone; iOS 17.6.1; Scale/2.00)`,
    };
    const rest = {url, headers};
    let {code, data, message} = await httpRequest(rest);
    let _msg;
    _msg = (code == 'success') ? `能量体：${parseFloat(data?.total)}` : '';//parseFloat('2.00')
    //{"code":"success","data":{"total":"2.00"},"message":"API调用成功"}
    pushMsg(_msg);

}

async function httpRequest(options) {
    try {
        options = options.url ? options : { url: options };
        const _method = options?._method || ('body' in options ? 'post' : 'get');
        const _respType = options?._respType || 'body';
        const _timeout = options?._timeout || 15e3;
        const _http = [
            new Promise((_, reject) => setTimeout(() => reject(`⛔️ 请求超时: ${options['url']}`), _timeout)),
            new Promise((resolve, reject) => {
                debug(options, '[Request]');
                $[_method.toLowerCase()](options, (error, response, data) => {
                    //debug(response, '[response]');
                    debug(data, '[data]');
                    error && $.log($.toStr(error));
                    if (_respType !== 'all') {
                        resolve($.toObj(response?.[_respType], response?.[_respType]));
                    } else {
                        resolve(response);
                    }
                })
            })
        ];
        return await Promise.race(_http);
    } catch (err) {
        $.logErr(err);
    }
}

// 脚本执行入口
!(async () => {
    if (typeof $request !== `undefined`) {
        getCk();
    } else {
        if (!CK_Val) throw new Error('❌请先获取Token🎉')
        CryptoJS = await intCryptoJS();
        await main();
    }
})().catch((e) => $.messages.push(e.message || e) && $.logErr(e))
    .finally(async () => {
        await sendMsg($.messages.join('\n').trimStart().trimEnd());// 推送通知
        $.done();
    })

//--------
function pushMsg(msg) {
    $.messages.push(msg.trimEnd()), $.log(msg.trimEnd());
}

//加载 crypto-js
async function intCryptoJS() {
    function Eval_Crypto(script_str) {
        const evalFunc = $.isNode() ? global.eval : eval;
        evalFunc(script_str);
        return $.isNode() ? global.CryptoJS : CryptoJS;
    }
    if($.is_debug !== 'true'){//调试模式默认从网络读取js脚本
        let script_str = ($.isNode() ? require("crypto-js") : $.getdata("cryptojs_Script")) || "";
        if ($.isNode()) {
            $.log("✅ " + $.name + ": node环境，默认使用crypto-js模块");
            return script_str;
        }
        if (script_str && Object.keys(script_str).length) {
            $.log("✅ " + $.name + ": 缓存中存在CryptoJS代码, 跳过下载");
            return Eval_Crypto(script_str)
        }
    }
    $.log("🚀 " + "开始下载CryptoJS代码");
    // const script_str = (await $.http.get('http://192.168.2.170:8080/crypto-js.min.js')).body;
    // Eval_Crypto(script_str);
    return new Promise(async resolve => {
        $.getScript('https://cdnjs.cloudflare.com/ajax/libs/crypto-js/4.1.1/crypto-js.min.js').then(script_str => {
            $.setdata(script_str, "cryptojs_Script");
            Eval_Crypto(script_str)
            $.log("✅ CryptoJS加载成功");
            resolve(CryptoJS);
        });
    });
}


function jsonToQueryString(t = {}) {
    return Object.keys(t).sort().map(e => `${encodeURIComponent(e)}=${encodeURIComponent(t[e])}`).join("&");
}

//DEBUG
function debug(content,title="debug"){let start=`\n-----${title}-----\n`;let end=`\n-----${$.time('HH:mm:ss')}-----\n`;if($.is_debug==='true'){if(typeof content=="string"){$.log(start+content+end);}else if(typeof content=="object"){$.log(start+$.toStr(content)+end);}}};

//GET ENV
function getEnv(...keys){for(let key of keys){var value=$.isNode()?process.env[key]||process.env[key.toUpperCase()]||process.env[key.toLowerCase()]||$.getdata(key):$.getdata(key);if(value)return value;}};

//到小写
function ObjectKeys2LowerCase(obj){return Object.fromEntries(Object.entries(obj).map(([k,v])=>[k.toLowerCase(),v]))};

//通知
async function sendMsg(message){if(!message)return;try{if($.isNode()){try{var notify=require('./sendNotify');}catch(e){var notify=require('./utils/sendNotify');}await notify.sendNotify($.name,message);}else{$.msg($.name,'',message);}}catch(e){$.log(`\n\n-----${$.name}-----\n${message}`);}};

//~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ENV
function Env(t,e){class s{constructor(t){this.env=t}send(t,e="GET"){t="string"==typeof t?{url:t}:t;let s=this.get;return"POST"===e&&(s=this.post),new Promise((e,a)=>{s.call(this,t,(t,s,r)=>{t?a(t):e(s)})})}get(t){return this.send.call(this.env,t)}post(t){return this.send.call(this.env,t,"POST")}}return new class{constructor(t,e){this.name=t,this.http=new s(this),this.data=null,this.dataFile="box.dat",this.logs=[],this.isMute=!1,this.isNeedRewrite=!1,this.logSeparator="\n",this.encoding="utf-8",this.startTime=(new Date).getTime(),Object.assign(this,e),this.log("",`🔔${this.name}, 开始!`)}getEnv(){return"undefined"!=typeof $environment&&$environment["surge-version"]?"Surge":"undefined"!=typeof $environment&&$environment["stash-version"]?"Stash":"undefined"!=typeof module&&module.exports?"Node.js":"undefined"!=typeof $task?"Quantumult X":"undefined"!=typeof $loon?"Loon":"undefined"!=typeof $rocket?"Shadowrocket":void 0}isNode(){return"Node.js"===this.getEnv()}isQuanX(){return"Quantumult X"===this.getEnv()}isSurge(){return"Surge"===this.getEnv()}isLoon(){return"Loon"===this.getEnv()}isShadowrocket(){return"Shadowrocket"===this.getEnv()}isStash(){return"Stash"===this.getEnv()}toObj(t,e=null){try{return JSON.parse(t)}catch{return e}}toStr(t,e=null){try{return JSON.stringify(t)}catch{return e}}getjson(t,e){let s=e;const a=this.getdata(t);if(a)try{s=JSON.parse(this.getdata(t))}catch{}return s}setjson(t,e){try{return this.setdata(JSON.stringify(t),e)}catch{return!1}}getScript(t){return new Promise(e=>{this.get({url:t},(t,s,a)=>e(a))})}runScript(t,e){return new Promise(s=>{let a=this.getdata("@chavy_boxjs_userCfgs.httpapi");a=a?a.replace(/\n/g,"").trim():a;let r=this.getdata("@chavy_boxjs_userCfgs.httpapi_timeout");r=r?1*r:20,r=e&&e.timeout?e.timeout:r;const[i,o]=a.split("@"),n={url:`http://${o}/v1/scripting/evaluate`,body:{script_text:t,mock_type:"cron",timeout:r},headers:{"X-Key":i,Accept:"*/*"},timeout:r};this.post(n,(t,e,a)=>s(a))}).catch(t=>this.logErr(t))}loaddata(){if(!this.isNode())return{};{this.fs=this.fs?this.fs:require("fs"),this.path=this.path?this.path:require("path");const t=this.path.resolve(this.dataFile),e=this.path.resolve(process.cwd(),this.dataFile),s=this.fs.existsSync(t),a=!s&&this.fs.existsSync(e);if(!s&&!a)return{};{const a=s?t:e;try{return JSON.parse(this.fs.readFileSync(a))}catch(t){return{}}}}}writedata(){if(this.isNode()){this.fs=this.fs?this.fs:require("fs"),this.path=this.path?this.path:require("path");const t=this.path.resolve(this.dataFile),e=this.path.resolve(process.cwd(),this.dataFile),s=this.fs.existsSync(t),a=!s&&this.fs.existsSync(e),r=JSON.stringify(this.data);s?this.fs.writeFileSync(t,r):a?this.fs.writeFileSync(e,r):this.fs.writeFileSync(t,r)}}lodash_get(t,e,s){const a=e.replace(/\[(\d+)\]/g,".$1").split(".");let r=t;for(const t of a)if(r=Object(r)[t],void 0===r)return s;return r}lodash_set(t,e,s){return Object(t)!==t?t:(Array.isArray(e)||(e=e.toString().match(/[^.[\]]+/g)||[]),e.slice(0,-1).reduce((t,s,a)=>Object(t[s])===t[s]?t[s]:t[s]=Math.abs(e[a+1])>>0==+e[a+1]?[]:{},t)[e[e.length-1]]=s,t)}getdata(t){let e=this.getval(t);if(/^@/.test(t)){const[,s,a]=/^@(.*?)\.(.*?)$/.exec(t),r=s?this.getval(s):"";if(r)try{const t=JSON.parse(r);e=t?this.lodash_get(t,a,""):e}catch(t){e=""}}return e}setdata(t,e){let s=!1;if(/^@/.test(e)){const[,a,r]=/^@(.*?)\.(.*?)$/.exec(e),i=this.getval(a),o=a?"null"===i?null:i||"{}":"{}";try{const e=JSON.parse(o);this.lodash_set(e,r,t),s=this.setval(JSON.stringify(e),a)}catch(e){const i={};this.lodash_set(i,r,t),s=this.setval(JSON.stringify(i),a)}}else s=this.setval(t,e);return s}getval(t){switch(this.getEnv()){case"Surge":case"Loon":case"Stash":case"Shadowrocket":return $persistentStore.read(t);case"Quantumult X":return $prefs.valueForKey(t);case"Node.js":return this.data=this.loaddata(),this.data[t];default:return this.data&&this.data[t]||null}}setval(t,e){switch(this.getEnv()){case"Surge":case"Loon":case"Stash":case"Shadowrocket":return $persistentStore.write(t,e);case"Quantumult X":return $prefs.setValueForKey(t,e);case"Node.js":return this.data=this.loaddata(),this.data[e]=t,this.writedata(),!0;default:return this.data&&this.data[e]||null}}initGotEnv(t){this.got=this.got?this.got:require("got"),this.cktough=this.cktough?this.cktough:require("tough-cookie"),this.ckjar=this.ckjar?this.ckjar:new this.cktough.CookieJar,t&&(t.headers=t.headers?t.headers:{},void 0===t.headers.Cookie&&void 0===t.cookieJar&&(t.cookieJar=this.ckjar))}get(t,e=(()=>{})){switch(t.headers&&(delete t.headers["Content-Type"],delete t.headers["Content-Length"],delete t.headers["content-type"],delete t.headers["content-length"]),t.params&&(t.url+="?"+this.queryStr(t.params)),this.getEnv()){case"Surge":case"Loon":case"Stash":case"Shadowrocket":default:this.isSurge()&&this.isNeedRewrite&&(t.headers=t.headers||{},Object.assign(t.headers,{"X-Surge-Skip-Scripting":!1})),$httpClient.get(t,(t,s,a)=>{!t&&s&&(s.body=a,s.statusCode=s.status?s.status:s.statusCode,s.status=s.statusCode),e(t,s,a)});break;case"Quantumult X":this.isNeedRewrite&&(t.opts=t.opts||{},Object.assign(t.opts,{hints:!1})),$task.fetch(t).then(t=>{const{statusCode:s,statusCode:a,headers:r,body:i,bodyBytes:o}=t;e(null,{status:s,statusCode:a,headers:r,body:i,bodyBytes:o},i,o)},t=>e(t&&t.error||"UndefinedError"));break;case"Node.js":let s=require("iconv-lite");this.initGotEnv(t),this.got(t).on("redirect",(t,e)=>{try{if(t.headers["set-cookie"]){const s=t.headers["set-cookie"].map(this.cktough.Cookie.parse).toString();s&&this.ckjar.setCookieSync(s,null),e.cookieJar=this.ckjar}}catch(t){this.logErr(t)}}).then(t=>{const{statusCode:a,statusCode:r,headers:i,rawBody:o}=t,n=s.decode(o,this.encoding);e(null,{status:a,statusCode:r,headers:i,rawBody:o,body:n},n)},t=>{const{message:a,response:r}=t;e(a,r,r&&s.decode(r.rawBody,this.encoding))})}}post(t,e=(()=>{})){const s=t.method?t.method.toLocaleLowerCase():"post";switch(t.body&&t.headers&&!t.headers["Content-Type"]&&!t.headers["content-type"]&&(t.headers["content-type"]="application/x-www-form-urlencoded"),t.headers&&(delete t.headers["Content-Length"],delete t.headers["content-length"]),this.getEnv()){case"Surge":case"Loon":case"Stash":case"Shadowrocket":default:this.isSurge()&&this.isNeedRewrite&&(t.headers=t.headers||{},Object.assign(t.headers,{"X-Surge-Skip-Scripting":!1})),$httpClient[s](t,(t,s,a)=>{!t&&s&&(s.body=a,s.statusCode=s.status?s.status:s.statusCode,s.status=s.statusCode),e(t,s,a)});break;case"Quantumult X":t.method=s,this.isNeedRewrite&&(t.opts=t.opts||{},Object.assign(t.opts,{hints:!1})),$task.fetch(t).then(t=>{const{statusCode:s,statusCode:a,headers:r,body:i,bodyBytes:o}=t;e(null,{status:s,statusCode:a,headers:r,body:i,bodyBytes:o},i,o)},t=>e(t&&t.error||"UndefinedError"));break;case"Node.js":let a=require("iconv-lite");this.initGotEnv(t);const{url:r,...i}=t;this.got[s](r,i).then(t=>{const{statusCode:s,statusCode:r,headers:i,rawBody:o}=t,n=a.decode(o,this.encoding);e(null,{status:s,statusCode:r,headers:i,rawBody:o,body:n},n)},t=>{const{message:s,response:r}=t;e(s,r,r&&a.decode(r.rawBody,this.encoding))})}}time(t,e=null){const s=e?new Date(e):new Date;let a={"M+":s.getMonth()+1,"d+":s.getDate(),"H+":s.getHours(),"m+":s.getMinutes(),"s+":s.getSeconds(),"q+":Math.floor((s.getMonth()+3)/3),S:s.getMilliseconds()};/(y+)/.test(t)&&(t=t.replace(RegExp.$1,(s.getFullYear()+"").substr(4-RegExp.$1.length)));for(let e in a)new RegExp("("+e+")").test(t)&&(t=t.replace(RegExp.$1,1==RegExp.$1.length?a[e]:("00"+a[e]).substr((""+a[e]).length)));return t}queryStr(t){let e="";for(const s in t){let a=t[s];null!=a&&""!==a&&("object"==typeof a&&(a=JSON.stringify(a)),e+=`${s}=${a}&`)}return e=e.substring(0,e.length-1),e}msg(e=t,s="",a="",r){const i=t=>{switch(typeof t){case void 0:return t;case"string":switch(this.getEnv()){case"Surge":case"Stash":default:return{url:t};case"Loon":case"Shadowrocket":return t;case"Quantumult X":return{"open-url":t};case"Node.js":return}case"object":switch(this.getEnv()){case"Surge":case"Stash":case"Shadowrocket":default:{let e=t.url||t.openUrl||t["open-url"];return{url:e}}case"Loon":{let e=t.openUrl||t.url||t["open-url"],s=t.mediaUrl||t["media-url"];return{openUrl:e,mediaUrl:s}}case"Quantumult X":{let e=t["open-url"]||t.url||t.openUrl,s=t["media-url"]||t.mediaUrl,a=t["update-pasteboard"]||t.updatePasteboard;return{"open-url":e,"media-url":s,"update-pasteboard":a}}case"Node.js":return}default:return}};if(!this.isMute)switch(this.getEnv()){case"Surge":case"Loon":case"Stash":case"Shadowrocket":default:$notification.post(e,s,a,i(r));break;case"Quantumult X":$notify(e,s,a,i(r));break;case"Node.js":}if(!this.isMuteLog){let t=["","==============📣系统通知📣=============="];t.push(e),s&&t.push(s),a&&t.push(a),console.log(t.join("\n")),this.logs=this.logs.concat(t)}}log(...t){t.length>0&&(this.logs=[...this.logs,...t]),console.log(t.join(this.logSeparator))}logErr(t,e){switch(this.getEnv()){case"Surge":case"Loon":case"Stash":case"Shadowrocket":case"Quantumult X":default:this.log("",`❗️${this.name}, 错误!`,t);break;case"Node.js":this.log("",`❗️${this.name}, 错误!`,t.stack)}}wait(t){return new Promise(e=>setTimeout(e,t))}done(t={}){const e=(new Date).getTime(),s=(e-this.startTime)/1e3;switch(this.log("",`🔔${this.name}, 结束! 🕛 ${s} 秒`),this.log(),this.getEnv()){case"Surge":case"Loon":case"Stash":case"Shadowrocket":case"Quantumult X":default:$done(t);break;case"Node.js":process.exit(1)}}}(t,e)}
