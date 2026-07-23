// alert('script.js开始加载...');

// ==================== Firebase配置 ====================
const firebaseConfig = {
    apiKey: "AIzaSyCeYcNSLC4JHuiri1HysoC1h7c2pxzagXY",
    authDomain: "ai-course-scheduler-62b4e.firebaseapp.com",
    projectId: "ai-course-scheduler-62b4e",
    storageBucket: "ai-course-scheduler-62b4e.firebasestorage.app",
    messagingSenderId: "949503763016",
    appId: "1:949503763016:web:548e95a1fe35502f686e7d",
    measurementId: "G-839F1P0116"
};

// 初始化Firebase
let firebaseApp = null;
let firebaseAuth = null;
let firebaseFirestore = null;
let currentUser = null;

// 动态加载Firebase SDK
async function loadFirebaseSDK() {
    // 先尝试本地文件，再尝试CDN
    const localUrls = [
        'js/lib/firebase-app.js',
        'js/lib/firebase-auth.js',
        'js/lib/firebase-firestore.js'
    ];
    const cdnUrls = [
        'https://www.gstatic.com/firebasejs/8.10.0/firebase-app.js',
        'https://www.gstatic.com/firebasejs/8.10.0/firebase-auth.js',
        'https://www.gstatic.com/firebasejs/8.10.0/firebase-firestore.js'
    ];
    
    const urls = [...localUrls, ...cdnUrls];
    
    for (let i = 0; i < urls.length; i++) {
        const url = urls[i];
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            const scriptContent = await response.text();
            
            // 检查是否是真实的SDK（包含SDK_VERSION）
            if (!scriptContent.includes('SDK_VERSION')) {
                console.warn(`跳过非SDK文件: ${url}`);
                continue;
            }
            
            const script = document.createElement('script');
            script.textContent = scriptContent;
            document.head.appendChild(script);
            console.log(`成功加载: ${url}`);
            
            // 如果是app.js，等待它执行
            if (url.includes('firebase-app')) {
                await new Promise((resolve) => {
                    let attempts = 0;
                    const checkInterval = setInterval(() => {
                        attempts++;
                        try {
                            if (typeof firebase !== 'undefined') {
                                clearInterval(checkInterval);
                                resolve();
                            }
                        } catch (e) {}
                        if (attempts >= 10) {
                            clearInterval(checkInterval);
                            resolve();
                        }
                    }, 50);
                });
            }
        } catch (error) {
            console.error(`加载失败: ${url}`, error);
            // 如果是本地文件失败，继续尝试下一个
            if (i < localUrls.length - 1) {
                continue;
            }
            // 如果是CDN文件失败，返回false
            if (i >= localUrls.length) {
                return false;
            }
        }
    }
    
    // 等待脚本执行
    return new Promise((resolve) => {
        let attempts = 0;
        const maxAttempts = 20;
        const checkInterval = setInterval(() => {
            attempts++;
            try {
                if (typeof firebase !== 'undefined') {
                    clearInterval(checkInterval);
                    console.log('Firebase SDK动态加载完成！');
                    resolve(true);
                }
            } catch (e) {
                // 继续等待
            }
            
            if (attempts >= maxAttempts) {
                clearInterval(checkInterval);
                resolve(false);
            }
        }, 100);
    });
}

function initFirebase() {
    if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "YOUR_API_KEY") {
        console.warn('Firebase未配置，使用本地存储模式');
        return false;
    }
    
    // 检查firebase是否已加载 - 使用try-catch防止ReferenceError
    let firebaseAvailable = false;
    try {
        firebaseAvailable = typeof firebase !== 'undefined';
    } catch (e) {
        firebaseAvailable = false;
    }
    
    // 如果SDK还没加载完成，尝试动态加载
    if (!firebaseAvailable) {
        console.log('尝试动态加载Firebase SDK...');
        loadFirebaseSDK().then((success) => {
            if (success) {
                initFirebase();
            } else {
                console.warn('Firebase SDK动态加载失败');
                showNotification('⚠️ Firebase SDK加载失败，已切换到本地存储模式', 'info');
            }
        });
        return false;
    }
    
    // 检查是否是真实的Firebase SDK
    let isRealFirebase = false;
    if (firebaseAvailable) {
        try {
            // 真实的Firebase SDK会有SDK_VERSION属性或更复杂的结构
            isRealFirebase = !!firebase.SDK_VERSION || typeof firebase.initializeApp === 'function' && typeof firebase.auth === 'function' && typeof firebase.firestore === 'function';
            console.log('Firebase SDK检测:', { SDK_VERSION: firebase.SDK_VERSION, isRealFirebase });
        } catch (e) {
            isRealFirebase = false;
        }
    }
    
    if (!isRealFirebase) {
        console.warn('Firebase SDK无法加载或使用的是占位文件');
        // 在DOM加载完成后显示通知
        setTimeout(() => {
            showNotification('⚠️ Firebase SDK未加载，已切换到本地存储模式。请按README配置VPN并下载SDK文件。', 'info');
        }, 1000);
        return false;
    }
    
    try {
        firebaseApp = firebase.initializeApp(firebaseConfig);
        firebaseAuth = firebase.auth();
        firebaseFirestore = firebase.firestore();
        
        // 启用离线支持
        firebaseFirestore.enablePersistence()
            .catch((err) => {
                if (err.code === 'failed-precondition') {
                    console.warn('Firestore离线支持失败：多标签页同时打开');
                } else if (err.code === 'unimplemented') {
                    console.warn('Firestore离线支持失败：当前浏览器不支持');
                }
            });
        
        // 检测当前用户状态
        firebaseAuth.onAuthStateChanged((user) => {
            if (user) {
                currentUser = user;
                localStorage.setItem('currentUser', JSON.stringify({ email: user.email, uid: user.uid }));
                updateAuthUI();
                syncDataFromFirestore();
                console.log('Firebase用户已登录:', user.email);
                showNotification('已登录，正在同步云端数据...', 'info');
            } else {
                console.log('Firebase用户未登录');
            }
        });
        
        console.log('Firebase初始化成功！');
        return true;
    } catch (error) {
        console.error('Firebase初始化失败:', error);
        return false;
    }
}

// ==================== 认证功能 ====================

// 打开登录模态框
function openAuthModal() {
    document.getElementById('authModalOverlay').classList.add('active');
}

// 关闭登录模态框
function closeAuthModal() {
    document.getElementById('authModalOverlay').classList.remove('active');
}

// 切换登录/注册标签
function switchAuthTab(tab) {
    const loginTab = document.getElementById('loginTab');
    const registerTab = document.getElementById('registerTab');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    
    if (tab === 'login') {
        loginTab.classList.add('active');
        registerTab.classList.remove('active');
        loginForm.style.display = 'block';
        registerForm.style.display = 'none';
        document.getElementById('authModalTitle').textContent = '🔐 登录';
    } else {
        registerTab.classList.add('active');
        loginTab.classList.remove('active');
        registerForm.style.display = 'block';
        loginForm.style.display = 'none';
        document.getElementById('authModalTitle').textContent = '📝 注册';
    }
}

// 登录
async function login(email, password) {
    console.log('login函数被调用:', email, password);
    console.log('firebaseAuth:', firebaseAuth);
    console.log('firebaseApp:', firebaseApp);
    console.log('firebaseFirestore:', firebaseFirestore);
    
    // 如果Firebase可用，使用Firebase认证
    if (firebaseAuth) {
        try {
            const result = await firebaseAuth.signInWithEmailAndPassword(email, password);
            currentUser = result.user;
            localStorage.setItem('currentUser', JSON.stringify({ email: currentUser.email, uid: currentUser.uid }));
            updateAuthUI();
            closeAuthModal();
            await syncDataFromFirestore();
            showNotification('登录成功！已同步云端数据');
        } catch (error) {
            console.error('Firebase登录失败:', error);
            showNotification(`登录失败：${error.message}`, 'error');
        }
    } else {
        // 降级到本地存储模式
        try {
            const users = JSON.parse(localStorage.getItem('localUsers') || '{}');
            
            if (!users[email]) {
                showNotification('该邮箱未注册！', 'error');
                return;
            }
            
            const hashedPassword = btoa(password);
            if (users[email].password !== hashedPassword) {
                showNotification('密码错误！', 'error');
                return;
            }
            
            currentUser = { email };
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
            
            updateAuthUI();
            closeAuthModal();
            showNotification('登录成功！（本地模式）');
        } catch (error) {
            showNotification(`登录失败：${error.message}`, 'error');
        }
    }
}

// 注册
async function register(email, password) {
    console.log('register函数被调用:', email, password);
    
    // 如果Firebase可用，使用Firebase认证
    if (firebaseAuth) {
        try {
            const result = await firebaseAuth.createUserWithEmailAndPassword(email, password);
            currentUser = result.user;
            localStorage.setItem('currentUser', JSON.stringify({ email: currentUser.email, uid: currentUser.uid }));
            await createUserProfile(currentUser.uid, email);
            updateAuthUI();
            closeAuthModal();
            showNotification('注册成功！已创建云端账户');
        } catch (error) {
            console.error('Firebase注册失败:', error);
            showNotification(`注册失败：${error.message}`, 'error');
        }
    } else {
        // 降级到本地存储模式
        try {
            const users = JSON.parse(localStorage.getItem('localUsers') || '{}');
            
            if (users[email]) {
                showNotification('该邮箱已被注册！', 'error');
                return;
            }
            
            const hashedPassword = btoa(password);
            
            users[email] = {
                email,
                password: hashedPassword,
                createdAt: Date.now()
            };
            
            localStorage.setItem('localUsers', JSON.stringify(users));
            
            currentUser = { email };
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
            
            updateAuthUI();
            closeAuthModal();
            showNotification('注册成功！（本地模式）');
        } catch (error) {
            showNotification(`注册失败：${error.message}`, 'error');
        }
    }
}

// 退出登录
async function logout() {
    if (firebaseAuth) {
        try {
            await firebaseAuth.signOut();
            currentUser = null;
            localStorage.removeItem('currentUser');
            updateAuthUI();
            showNotification('已退出登录，云端数据已保存');
        } catch (error) {
            showNotification(`退出失败：${error.message}`, 'error');
        }
    } else {
        try {
            currentUser = null;
            localStorage.removeItem('currentUser');
            updateAuthUI();
            showNotification('已退出登录');
        } catch (error) {
            showNotification(`退出失败：${error.message}`, 'error');
        }
    }
}

// 创建用户Profile
async function createUserProfile(uid, email) {
    if (!firebaseFirestore) return;
    try {
        await firebaseFirestore.collection('users').doc(uid).set({
            email,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
    } catch (error) {
        console.error('创建用户Profile失败:', error);
    }
}

// 从Firestore同步数据
async function syncDataFromFirestore() {
    if (!firebaseFirestore || !currentUser) return;
    
    try {
        const uid = currentUser.uid;
        
        // 同步学习记录
        const studyRecordsRef = firebaseFirestore.collection('users').doc(uid).collection('studyRecords');
        const studyRecordsSnapshot = await studyRecordsRef.get();
        const cloudStudyRecords = {};
        studyRecordsSnapshot.forEach(doc => {
            cloudStudyRecords[doc.id] = doc.data();
        });
        if (Object.keys(cloudStudyRecords).length > 0) {
            localStorage.setItem('studyRecords', JSON.stringify(cloudStudyRecords));
            loadStudyRecords();
        }
        
        // 同步搜索历史
        const searchHistoryRef = firebaseFirestore.collection('users').doc(uid).collection('searchHistory');
        const searchHistorySnapshot = await searchHistoryRef.get();
        const cloudSearchHistory = [];
        searchHistorySnapshot.forEach(doc => {
            cloudSearchHistory.push(doc.data());
        });
        if (cloudSearchHistory.length > 0) {
            localStorage.setItem('searchHistory', JSON.stringify(cloudSearchHistory));
        }
        
        showNotification('云端数据同步完成');
    } catch (error) {
        console.error('同步数据失败:', error);
    }
}

// 保存学习记录到Firestore
async function saveStudyRecordToFirestore(date, record) {
    if (!firebaseFirestore || !currentUser) return;
    
    try {
        const uid = currentUser.uid;
        await firebaseFirestore.collection('users').doc(uid).collection('studyRecords').doc(date).set(record);
    } catch (error) {
        console.error('保存学习记录失败:', error);
    }
}

// 保存搜索历史到Firestore
async function saveSearchHistoryToFirestore(query, resultCount, searchType, aiAnswer) {
    if (!firebaseFirestore || !currentUser) return;
    
    try {
        const uid = currentUser.uid;
        await firebaseFirestore.collection('users').doc(uid).collection('searchHistory').add({
            query,
            resultCount,
            searchType,
            aiAnswer,
            timestamp: firebase.firestore.FieldValue.serverTimestamp()
        });
    } catch (error) {
        console.error('保存搜索历史失败:', error);
    }
}

// 更新认证UI
function updateAuthUI() {
    const authStatus = document.getElementById('authStatus');
    const authBtn = document.getElementById('authBtn');
    
    if (currentUser) {
        authStatus.innerHTML = `
            <span class="auth-icon">✅</span>
            <span>${currentUser.email}</span>
        `;
        authBtn.textContent = '退出';
        authBtn.onclick = logout;
    } else {
        authStatus.innerHTML = `
            <span class="auth-icon">🔒</span>
            <span>未登录</span>
        `;
        authBtn.textContent = '登录';
        authBtn.onclick = openAuthModal;
    }
}

// 监听认证状态变化
function onAuthStateChanged(callback) {
    if (!firebaseAuth) return;
    
    firebaseAuth.onAuthStateChanged((user) => {
        currentUser = user;
        updateAuthUI();
        if (callback) callback(user);
    });
}

// ==================== Firestore数据操作 ====================

// 获取用户数据集合引用
function getUserCollection(collectionName) {
    if (!currentUser || !firebaseFirestore) return null;
    return firebaseFirestore.collection('users').doc(currentUser.uid).collection(collectionName);
}

// 同步学习记录到Firestore
async function syncStudyRecordToFirestore(date, record) {
    console.log('syncStudyRecordToFirestore - currentUser:', currentUser);
    console.log('syncStudyRecordToFirestore - firebaseFirestore:', firebaseFirestore);
    
    const collection = getUserCollection('studyRecords');
    console.log('syncStudyRecordToFirestore - collection:', collection);
    
    if (!collection) {
        console.warn('无法获取collection，跳过同步');
        return;
    }
    
    try {
        await collection.doc(date).set(record);
        console.log('学习记录同步到Firestore成功:', date);
    } catch (error) {
        console.error('同步学习记录失败:', error);
    }
}

// 同步知识库到Firestore
async function syncKnowledgeToFirestore(knowledge) {
    const collection = getUserCollection('knowledge');
    if (!collection) return;
    
    try {
        await collection.doc(knowledge.id).set(knowledge);
    } catch (error) {
        console.error('同步知识库失败:', error);
    }
}

// 同步搜索历史到Firestore
async function syncSearchHistoryToFirestore(record) {
    const collection = getUserCollection('searchHistory');
    if (!collection) return;
    
    try {
        await collection.doc(record.id).set(record);
    } catch (error) {
        console.error('同步搜索历史失败:', error);
    }
}

// 从Firestore同步数据
async function syncDataFromFirestore() {
    if (!currentUser) return;
    
    // 同步学习记录
    const studyRecordsCollection = getUserCollection('studyRecords');
    if (studyRecordsCollection) {
        try {
            const snapshot = await studyRecordsCollection.get();
            const records = {};
            snapshot.forEach(doc => {
                records[doc.id] = doc.data();
            });
            
            // 合并到localStorage
            const localRecords = JSON.parse(localStorage.getItem('studyRecords') || '{}');
            localStorage.setItem('studyRecords', JSON.stringify({ ...localRecords, ...records }));
            
            // 更新UI
            renderHistory();
        } catch (error) {
            console.error('同步学习记录失败:', error);
        }
    }
    
    // 同步知识库
    const knowledgeCollection = getUserCollection('knowledge');
    if (knowledgeCollection) {
        try {
            const snapshot = await knowledgeCollection.get();
            snapshot.forEach(async doc => {
                const knowledge = doc.data();
                await saveKnowledge(knowledge);
            });
            
            // 更新UI
            await renderKnowledgeList();
        } catch (error) {
            console.error('同步知识库失败:', error);
        }
    }
    
    // 同步搜索历史
    const searchHistoryCollection = getUserCollection('searchHistory');
    if (searchHistoryCollection) {
        try {
            const snapshot = await searchHistoryCollection.get();
            const records = [];
            snapshot.forEach(doc => {
                records.push(doc.data());
            });
            
            // 合并到localStorage
            const localHistory = JSON.parse(localStorage.getItem('searchHistory') || '[]');
            localStorage.setItem('searchHistory', JSON.stringify([...records, ...localHistory]));
        } catch (error) {
            console.error('同步搜索历史失败:', error);
        }
    }
    
    showNotification('数据已同步');
}

const coursesData = [
    {"id": 1, "month": "7月", "week": "W1", "phase": "python与工程地基", "date": "2026-07-22", "weekday": "周三", "dayNumber": 1, "theme": "Python快速上手（一）", "topics": ["变量", "数据类型", "输入输出", "字符串操作"], "course": {"platform": "B站", "search": "黑马程序员 Python入门教程 2024", "content": "P1-P60", "url": "https://search.bilibili.com/all?keyword=黑马程序员%20Python入门教程%202024"}, "mastery": "能独立运行Python程序，完成基本的数据操作", "assessment": "完成当天代码练习，并提交至GitHub", "type": "learning"},
    {"id": 2, "month": "7月", "week": "W1", "phase": "python与工程地基", "date": "2026-07-23", "weekday": "周四", "dayNumber": 2, "theme": "Python快速上手（二）", "topics": ["列表/字典", "if/for/while逻辑控制"], "course": {"platform": "B站", "search": "黑马程序员 Python入门教程 2024", "content": "P61-P120", "url": "https://search.bilibili.com/all?keyword=黑马程序员%20Python入门教程%202024"}, "mastery": "能使用条件判断和循环结构处理数据", "assessment": "完成当天代码练习，并提交至GitHub", "type": "learning"},
    {"id": 3, "month": "7月", "week": "W1", "phase": "python与工程地基", "date": "2026-07-24", "weekday": "周五", "dayNumber": 3, "theme": "Python数据处理必备", "topics": ["函数定义", "文件读写", "模块导入", "异常处理"], "course": {"platform": "B站", "search": "黑马程序员 Python入门教程", "content": "P121-P180", "url": "https://search.bilibili.com/all?keyword=黑马程序员%20Python入门教程"}, "mastery": "能封装函数，读写文件，处理程序异常", "assessment": "编写一个函数，读取文本文件并统计词频", "type": "learning"},
    {"id": 4, "month": "7月", "week": "W1", "phase": "python与工程地基", "date": "2026-07-25", "weekday": "周六", "dayNumber": null, "theme": "补漏与自测", "topics": [], "course": null, "mastery": "复习本周所有内容", "assessment": "完成LeetCode简单题目2道（字符串、列表）", "type": "review"},
    {"id": 5, "month": "7月", "week": "W1", "phase": "python与工程地基", "date": "2026-07-26", "weekday": "周日", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "完成一个命令行待办事项工具，支持增删改查", "assessment": "提交完整代码，功能正常运行", "type": "assessment"},
    {"id": 6, "month": "7月", "week": "W2", "phase": "python与工程地基", "date": "2026-07-27", "weekday": "周一", "dayNumber": 4, "theme": "Python数据分析入门", "topics": ["Numpy数组操作", "Pandas读取CSV", "数据筛选与分组"], "course": {"platform": "B站", "search": "10小时精通Python数据处理", "content": "Numpy/Pandas部分", "url": "https://search.bilibili.com/all?keyword=10小时精通Python数据处理"}, "mastery": "能用Pandas进行数据加载和基本统计分析", "assessment": "用Pandas分析Titanic数据集，计算各舱位生存率", "type": "learning"},
    {"id": 7, "month": "7月", "week": "W2", "phase": "python与工程地基", "date": "2026-07-28", "weekday": "周二", "dayNumber": 5, "theme": "Git版本控制", "topics": ["Git安装", "仓库初始化", "add/commit/push", "分支管理"], "course": {"platform": "B站", "search": "Git入门到精通 黑马", "content": "2小时版", "url": "https://search.bilibili.com/all?keyword=Git入门到精通%20黑马"}, "mastery": "能独立使用Git进行代码版本管理", "assessment": "将本地代码推送至GitHub远程仓库", "type": "learning"},
    {"id": 8, "month": "7月", "week": "W2", "phase": "python与工程地基", "date": "2026-07-29", "weekday": "周三", "dayNumber": 6, "theme": "Linux基础", "topics": ["目录结构", "文件操作", "权限管理", "vim编辑器"], "course": {"platform": "B站", "search": "Linux基础教程 尚硅谷", "content": "前3小时", "url": "https://search.bilibili.com/all?keyword=Linux基础教程%20尚硅谷"}, "mastery": "能在Linux（或WSL）环境下进行基本操作", "assessment": "在Linux环境下，使用vim编写一个Python脚本并执行", "type": "learning"},
    {"id": 9, "month": "7月", "week": "W2", "phase": "python与工程地基", "date": "2026-07-30", "weekday": "周四", "dayNumber": 7, "theme": "Web框架入门", "topics": ["FastAPI路由", "请求体", "Swagger自动文档"], "course": {"platform": "B站", "search": "FastAPI从零搭建项目", "content": "3小时版", "url": "https://search.bilibili.com/all?keyword=FastAPI从零搭建项目"}, "mastery": "能用FastAPI创建一个简单的API接口", "assessment": "编写一个/hello接口，返回JSON格式数据", "type": "learning"},
    {"id": 10, "month": "7月", "week": "W2", "phase": "python与工程地基", "date": "2026-07-31", "weekday": "周五", "dayNumber": 8, "theme": "接口开发实战", "topics": ["参数校验", "Postman接口测试", "CORS跨域"], "course": {"platform": "B站", "search": "FastAPI从零搭建项目", "content": "进阶部分", "url": "https://search.bilibili.com/all?keyword=FastAPI从零搭建项目"}, "mastery": "能开发一个接收POST请求并处理数据的API", "assessment": "编写一个/ask接口，接收问题，返回固定回答", "type": "learning"},
    {"id": 11, "month": "8月", "week": "W2", "phase": "python与工程地基", "date": "2026-08-01", "weekday": "周六", "dayNumber": null, "theme": "补漏与自测", "topics": [], "course": null, "mastery": "复习Git、Linux、FastAPI", "assessment": "无", "type": "review"},
    {"id": 12, "month": "8月", "week": "W2", "phase": "python与工程地基", "date": "2026-08-02", "weekday": "周日", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "将FastAPI服务部署到Linux环境，并用curl成功请求", "assessment": "提交部署成功的截图和GitHub代码链接", "type": "assessment"},
    {"id": 13, "month": "8月", "week": "W3", "phase": "机器学习与深度学习入门", "date": "2026-08-03", "weekday": "周一", "dayNumber": 9, "theme": "机器学习基础（一）", "topics": ["监督学习", "线性回归", "损失函数", "梯度下降"], "course": {"platform": "Coursera/B站", "search": "吴恩达 Machine Learning Specialization", "content": "第一周", "url": "https://search.bilibili.com/all?keyword=吴恩达%20Machine%20Learning%20Specialization"}, "mastery": "能解释线性回归原理", "assessment": "完成课程配套练习", "type": "learning"},
    {"id": 14, "month": "8月", "week": "W3", "phase": "机器学习与深度学习入门", "date": "2026-08-04", "weekday": "周二", "dayNumber": 10, "theme": "机器学习基础（二）", "topics": ["逻辑回归", "分类问题", "评估指标"], "course": {"platform": "Coursera/B站", "search": "吴恩达 Machine Learning Specialization", "content": "第二周", "url": "https://search.bilibili.com/all?keyword=吴恩达%20Machine%20Learning%20Specialization"}, "mastery": "能解释逻辑回归与线性回归的区别", "assessment": "完成课程配套练习", "type": "learning"},
    {"id": 15, "month": "8月", "week": "W3", "phase": "机器学习与深度学习入门", "date": "2026-08-05", "weekday": "周三", "dayNumber": 11, "theme": "机器学习实战", "topics": ["使用sklearn训练模型", "数据集划分", "过拟合与正则化"], "course": {"platform": "Coursera/B站", "search": "吴恩达 Machine Learning Specialization", "content": "相关章节", "url": "https://search.bilibili.com/all?keyword=吴恩达%20Machine%20Learning%20Specialization"}, "mastery": "能用sklearn完成一个完整的机器学习项目", "assessment": "用sklearn训练房价预测模型，并评估性能", "type": "learning"},
    {"id": 16, "month": "8月", "week": "W3", "phase": "机器学习与深度学习入门", "date": "2026-08-06", "weekday": "周四", "dayNumber": 12, "theme": "神经网络基础", "topics": ["感知机", "激活函数", "反向传播"], "course": {"platform": "B站", "search": "李沐 动手学深度学习", "content": "第3章", "url": "https://search.bilibili.com/all?keyword=李沐%20动手学深度学习"}, "mastery": "能解释神经网络的工作原理", "assessment": "推导简单的反向传播过程", "type": "learning"},
    {"id": 17, "month": "8月", "week": "W3", "phase": "机器学习与深度学习入门", "date": "2026-08-07", "weekday": "周五", "dayNumber": 13, "theme": "PyTorch入门", "topics": ["Tensor操作", "自动求导", "Dataset/DataLoader"], "course": {"platform": "B站", "search": "李沐 动手学深度学习", "content": "第2章", "url": "https://search.bilibili.com/all?keyword=李沐%20动手学深度学习"}, "mastery": "能使用PyTorch进行基本的张量计算", "assessment": "实现一个简单的线性回归模型（PyTorch版）", "type": "learning"},
    {"id": 18, "month": "8月", "week": "W3", "phase": "机器学习与深度学习入门", "date": "2026-08-08", "weekday": "周六", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "使用PyTorch训练一个MNIST手写数字识别模型", "assessment": "模型测试准确率需 > 85%", "type": "assessment"},
    {"id": 19, "month": "8月", "week": "W3", "phase": "机器学习与深度学习入门", "date": "2026-08-09", "weekday": "周日", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "使用PyTorch训练一个MNIST手写数字识别模型", "assessment": "模型测试准确率需 > 85%", "type": "assessment"},
    {"id": 20, "month": "8月", "week": "W4", "phase": "机器学习与深度学习入门", "date": "2026-08-10", "weekday": "周一", "dayNumber": 14, "theme": "NLP与Transformer（一）", "topics": ["词嵌入（Word2vec）", "RNN/LSTM原理"], "course": {"platform": "B站", "search": "李沐 动手学深度学习", "content": "第8、10章", "url": "https://search.bilibili.com/all?keyword=李沐%20动手学深度学习"}, "mastery": "能解释词嵌入和RNN的基本概念", "assessment": "完成课后思考题", "type": "learning"},
    {"id": 21, "month": "8月", "week": "W4", "phase": "机器学习与深度学习入门", "date": "2026-08-11", "weekday": "周二", "dayNumber": 15, "theme": "NLP与Transformer（二）", "topics": ["注意力机制", "自注意力", "多头注意力"], "course": {"platform": "B站", "search": "李沐 Transformer论文精读", "content": "", "url": "https://search.bilibili.com/all?keyword=李沐%20Transformer论文精读"}, "mastery": "能手绘Transformer的注意力机制数据流图", "assessment": "向他人口头复述注意力机制", "type": "learning"},
    {"id": 22, "month": "8月", "week": "W4", "phase": "机器学习与深度学习入门", "date": "2026-08-12", "weekday": "周三", "dayNumber": 16, "theme": "NLP与Transformer（三）", "topics": ["Transformer的Encoder-Decoder结构", "位置编码"], "course": {"platform": "B站", "search": "李沐 Transformer论文精读", "content": "", "url": "https://search.bilibili.com/all?keyword=李沐%20Transformer论文精读"}, "mastery": "能说出Transformer的整体架构", "assessment": "画出Transformer模型结构框图", "type": "learning"},
    {"id": 23, "month": "8月", "week": "W4", "phase": "机器学习与深度学习入门", "date": "2026-08-13", "weekday": "周四", "dayNumber": 17, "theme": "HuggingFace与预训练模型", "topics": ["transformers库", "Pipeline", "Tokenizer"], "course": {"platform": "官网", "search": "Hugging Face NLP Course", "content": "第一章、二章", "url": "https://huggingface.co/learn/nlp-course/"}, "mastery": "能加载BERT模型进行文本分类", "assessment": "加载一个预训练的情感分析模型进行测试", "type": "learning"},
    {"id": 24, "month": "8月", "week": "W4", "phase": "机器学习与深度学习入门", "date": "2026-08-14", "weekday": "周五", "dayNumber": 18, "theme": "预训练模型微调实战", "topics": ["使用Trainer API微调BERT", "模型上传至Hub"], "course": {"platform": "官网", "search": "Hugging Face NLP Course", "content": "第三章、四章", "url": "https://huggingface.co/learn/nlp-course/"}, "mastery": "能对BERT进行微调，并上传到Hugging Face Hub", "assessment": "在SST-2数据集上完成BERT微调", "type": "learning"},
    {"id": 25, "month": "8月", "week": "W4", "phase": "机器学习与深度学习入门", "date": "2026-08-15", "weekday": "周六", "dayNumber": null, "theme": "阶段大作业", "topics": [], "course": null, "mastery": "整理学习笔记，撰写一篇关于Transformer的技术博客", "assessment": "博客需包含模型结构图、代码片段和结果分析", "type": "assessment"},
    {"id": 26, "month": "8月", "week": "W4", "phase": "机器学习与深度学习入门", "date": "2026-08-16", "weekday": "周日", "dayNumber": null, "theme": "阶段大作业", "topics": [], "course": null, "mastery": "整理学习笔记，撰写一篇关于Transformer的技术博客", "assessment": "博客需包含模型结构图、代码片段和结果分析", "type": "assessment"},
    {"id": 27, "month": "8月", "week": "W5", "phase": "大语言模型与API应用", "date": "2026-08-17", "weekday": "周一", "dayNumber": 19, "theme": "GPT原理与提示工程（一）", "topics": ["零样本", "少样本", "角色扮演"], "course": {"platform": "DeepLearning.AI/B站", "search": "ChatGPT Prompt Engineering for Developers", "content": "", "url": "https://search.bilibili.com/all?keyword=ChatGPT%20Prompt%20Engineering%20for%20Developers"}, "mastery": "能设计出不同角色的System Prompt", "assessment": "分别用专家和新手角色问同一个问题，对比输出", "type": "learning"},
    {"id": 28, "month": "8月", "week": "W5", "phase": "大语言模型与API应用", "date": "2026-08-18", "weekday": "周二", "dayNumber": 20, "theme": "提示工程（二）", "topics": ["思维链（CoT）", "提示词模板化", "结构化输出"], "course": {"platform": "DeepLearning.AI/B站", "search": "ChatGPT Prompt Engineering for Developers", "content": "", "url": "https://search.bilibili.com/all?keyword=ChatGPT%20Prompt%20Engineering%20for%20Developers"}, "mastery": "能用CoT引导模型进行复杂推理", "assessment": "设计CoT提示词，让模型正确解答鸡兔同笼问题", "type": "learning"},
    {"id": 29, "month": "8月", "week": "W5", "phase": "大语言模型与API应用", "date": "2026-08-19", "weekday": "周三", "dayNumber": 21, "theme": "大模型API开发（一）", "topics": ["API Key管理", "Chat接口调用", "多轮对话管理"], "course": {"platform": "官方文档", "search": "DeepSeek API或OpenAI API文档", "content": "", "url": "https://platform.openai.com/docs"}, "mastery": "能用Python代码实现与模型的连续对话", "assessment": "编写一个简单的命令行多轮对话程序", "type": "learning"},
    {"id": 30, "month": "8月", "week": "W5", "phase": "大语言模型与API应用", "date": "2026-08-20", "weekday": "周四", "dayNumber": 22, "theme": "大模型API开发（二）", "topics": ["流式输出（Streaming）", "参数调节"], "course": {"platform": "官方文档", "search": "DeepSeek API或OpenAI API文档", "content": "", "url": "https://platform.openai.com/docs"}, "mastery": "能实现类似ChatGPT的打字机效果", "assessment": "将之前的对话程序改为流式输出", "type": "learning"},
    {"id": 31, "month": "8月", "week": "W5", "phase": "大语言模型与API应用", "date": "2026-08-21", "weekday": "周五", "dayNumber": 23, "theme": "Function Calling", "topics": ["工具定义", "调用外部函数"], "course": {"platform": "B站/DeepLearning.AI", "search": "Function Calling实战教程", "content": "", "url": "https://search.bilibili.com/all?keyword=Function%20Calling实战教程"}, "mastery": "能让模型调用外部API获取实时信息", "assessment": "让模型通过调用函数回答天气问题", "type": "learning"},
    {"id": 32, "month": "8月", "week": "W5", "phase": "大语言模型与API应用", "date": "2026-08-22", "weekday": "周六", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "用FastAPI封装一个支持多轮对话和Function Calling的聊天服务", "assessment": "提供API文档和测试用例", "type": "assessment"},
    {"id": 33, "month": "8月", "week": "W5", "phase": "大语言模型与API应用", "date": "2026-08-23", "weekday": "周日", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "用FastAPI封装一个支持多轮对话和Function Calling的聊天服务", "assessment": "提供API文档和测试用例", "type": "assessment"},
    {"id": 34, "month": "8月", "week": "W6", "phase": "大语言模型与API应用", "date": "2026-08-24", "weekday": "周一", "dayNumber": 24, "theme": "开源LLM本地运行", "topics": ["Ollama安装与使用", "模型下载", "量化概念"], "course": {"platform": "B站", "search": "Ollama部署大模型教程", "content": "", "url": "https://search.bilibili.com/all?keyword=Ollama部署大模型教程"}, "mastery": "能在本地运行Qwen2或Llama3模型", "assessment": "在终端成功运行ollama run qwen2:7b并对话", "type": "learning"},
    {"id": 35, "month": "8月", "week": "W6", "phase": "大语言模型与API应用", "date": "2026-08-25", "weekday": "周二", "dayNumber": 25, "theme": "模型推理与对比", "topics": ["推理参数设置", "不同模型输出质量对比"], "course": {"platform": "B站", "search": "Ollama部署大模型教程", "content": "", "url": "https://search.bilibili.com/all?keyword=Ollama部署大模型教程"}, "mastery": "能比较开源模型与商业模型的差异", "assessment": "用同样的问题测试Qwen2和GPT-3.5，记录差异", "type": "learning"},
    {"id": 36, "month": "8月", "week": "W6", "phase": "大语言模型与API应用", "date": "2026-08-26", "weekday": "周三", "dayNumber": 26, "theme": "模型微调入门", "topics": ["LoRA原理", "QLoRA原理", "PEFT库介绍"], "course": {"platform": "B站", "search": "LLaMA-Factory 微调入门", "content": "", "url": "https://search.bilibili.com/all?keyword=LLaMA-Factory%20微调入门"}, "mastery": "能理解微调的原理和意义", "assessment": "完成LLaMA-Factory的环境搭建", "type": "learning"},
    {"id": 37, "month": "8月", "week": "W6", "phase": "大语言模型与API应用", "date": "2026-08-27", "weekday": "周四", "dayNumber": 27, "theme": "微调数据准备", "topics": ["Alpaca数据格式", "ShareGPT数据格式"], "course": {"platform": "B站", "search": "LLaMA-Factory 微调入门", "content": "", "url": "https://search.bilibili.com/all?keyword=LLaMA-Factory%20微调入门"}, "mastery": "能将自己准备的数据整理成微调格式", "assessment": "将100条对话数据转为Alpaca格式的JSON文件", "type": "learning"},
    {"id": 38, "month": "8月", "week": "W6", "phase": "大语言模型与API应用", "date": "2026-08-28", "weekday": "周五", "dayNumber": 28, "theme": "微调实战", "topics": ["使用LLaMA-Factory进行指令微调"], "course": {"platform": "B站", "search": "LLaMA-Factory 微调实战 2024", "content": "", "url": "https://search.bilibili.com/all?keyword=LLaMA-Factory%20微调实战%202024"}, "mastery": "能完成一个完整的微调流程", "assessment": "在1000条中文指令数据上微调Qwen2-0.5B模型", "type": "learning"},
    {"id": 39, "month": "8月", "week": "W6", "phase": "大语言模型与API应用", "date": "2026-08-29", "weekday": "周六", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "将微调后的模型部署为API服务，并与基础模型进行效果对比", "assessment": "提交效果对比报告（含案例）", "type": "assessment"},
    {"id": 40, "month": "8月", "week": "W6", "phase": "大语言模型与API应用", "date": "2026-08-30", "weekday": "周日", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "将微调后的模型部署为API服务，并与基础模型进行效果对比", "assessment": "提交效果对比报告（含案例）", "type": "assessment"},
    {"id": 41, "month": "9月", "week": "W7", "phase": "RAG从原理到项目", "date": "2026-09-01", "weekday": "周一", "dayNumber": 29, "theme": "RAG原理与文档加载", "topics": ["RAG概念", "PyPDFLoader", "Unstructured文档解析"], "course": {"platform": "DeepLearning.AI/B站", "search": "LangChain: Chat with Your Data", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain%20Chat%20with%20Your%20Data"}, "mastery": "能理解RAG的工作流程", "assessment": "成功加载一个PDF文件并打印其内容", "type": "learning"},
    {"id": 42, "month": "9月", "week": "W7", "phase": "RAG从原理到项目", "date": "2026-09-02", "weekday": "周二", "dayNumber": 30, "theme": "文本分割策略", "topics": ["递归字符分割", "按语义分割", "Chunk大小影响"], "course": {"platform": "DeepLearning.AI/B站", "search": "LangChain: Chat with Your Data", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain%20Chat%20with%20Your%20Data"}, "mastery": "能根据不同文档类型选择合适的分割策略", "assessment": "使用RecursiveCharacterTextSplitter分割PDF文档", "type": "learning"},
    {"id": 43, "month": "9月", "week": "W7", "phase": "RAG从原理到项目", "date": "2026-09-03", "weekday": "周三", "dayNumber": 31, "theme": "Embedding与向量化", "topics": ["OpenAI Embedding", "BGE模型", "向量维度概念"], "course": {"platform": "DeepLearning.AI/B站", "search": "LangChain: Chat with Your Data", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain%20Chat%20with%20Your%20Data"}, "mastery": "能将文本块转为向量", "assessment": "将分割后的文本块用Embedding模型向量化", "type": "learning"},
    {"id": 44, "month": "9月", "week": "W7", "phase": "RAG从原理到项目", "date": "2026-09-04", "weekday": "周四", "dayNumber": 32, "theme": "向量数据库", "topics": ["Chroma DB", "Milvus", "Faiss安装与使用"], "course": {"platform": "B站", "search": "Chroma向量数据库实战", "content": "", "url": "https://search.bilibili.com/all?keyword=Chroma向量数据库实战"}, "mastery": "能将向量数据存入数据库并进行相似度检索", "assessment": "将向量存入Chroma，并进行简单的Top-K检索测试", "type": "learning"},
    {"id": 45, "month": "9月", "week": "W7", "phase": "RAG从原理到项目", "date": "2026-09-05", "weekday": "周五", "dayNumber": 33, "theme": "构建问答链", "topics": ["RetrievalQA", "Stuff/Refine链", "Prompt模板注入上下文"], "course": {"platform": "DeepLearning.AI", "search": "LangChain: Chat with Your Data", "content": "后续章节", "url": "https://search.bilibili.com/all?keyword=LangChain%20Chat%20with%20Your%20Data"}, "mastery": "能构建一个完整的RAG问答链", "assessment": "搭建一个能回答PDF内容问题的命令行工具", "type": "learning"},
    {"id": 46, "month": "9月", "week": "W7", "phase": "RAG从原理到项目", "date": "2026-09-06", "weekday": "周六", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "实现带引用来源的问答系统", "assessment": "回答中需指明信息来源的页码或段落", "type": "assessment"},
    {"id": 47, "month": "9月", "week": "W7", "phase": "RAG从原理到项目", "date": "2026-09-07", "weekday": "周日", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "实现带引用来源的问答系统", "assessment": "回答中需指明信息来源的页码或段落", "type": "assessment"},
    {"id": 48, "month": "9月", "week": "W8", "phase": "RAG从原理到项目", "date": "2026-09-08", "weekday": "周一", "dayNumber": 34, "theme": "RAG系统评估", "topics": ["RAGAS", "TruLens", "检索命中率", "忠实度"], "course": {"platform": "官方文档/博客", "search": "RAGAS评估框架", "content": "", "url": "https://search.bilibili.com/all?keyword=RAGAS评估框架"}, "mastery": "能使用评估指标量化RAG系统性能", "assessment": "使用RAGAS评估自己的RAG系统", "type": "learning"},
    {"id": 49, "month": "9月", "week": "W8", "phase": "RAG从原理到项目", "date": "2026-09-09", "weekday": "周二", "dayNumber": 35, "theme": "RAG系统优化（一）", "topics": ["多路检索", "重排序（Rerank）"], "course": {"platform": "B站", "search": "RAG优化技巧", "content": "", "url": "https://search.bilibili.com/all?keyword=RAG优化技巧"}, "mastery": "能通过Rerank提升检索准确率", "assessment": "实现检索-重排序流程，对比优化前后的效果", "type": "learning"},
    {"id": 50, "month": "9月", "week": "W8", "phase": "RAG从原理到项目", "date": "2026-09-10", "weekday": "周三", "dayNumber": 36, "theme": "RAG系统优化（二）", "topics": ["混合检索（Hybrid Search）", "元数据过滤"], "course": {"platform": "B站", "search": "RAG优化技巧", "content": "", "url": "https://search.bilibili.com/all?keyword=RAG优化技巧"}, "mastery": "能结合关键词检索和向量检索", "assessment": "实现混合检索，并测试其效果", "type": "learning"},
    {"id": 51, "month": "9月", "week": "W8", "phase": "RAG从原理到项目", "date": "2026-09-11", "weekday": "周四", "dayNumber": 37, "theme": "项目A开发（一）", "topics": ["项目架构设计", "数据库设计", "接口设计"], "course": {"platform": "B站", "search": "LangChain全栈知识库项目", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain全栈知识库项目"}, "mastery": "能独立完成一个AI应用的架构设计", "assessment": "输出项目的技术方案设计文档", "type": "learning"},
    {"id": 52, "month": "9月", "week": "W8", "phase": "RAG从原理到项目", "date": "2026-09-12", "weekday": "周五", "dayNumber": 38, "theme": "项目A开发（二）", "topics": ["后端API开发", "流式SSE实现", "前端Gradio/Streamlit集成"], "course": {"platform": "B站", "search": "LangChain全栈知识库项目", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain全栈知识库项目"}, "mastery": "能完成项目的核心功能编码", "assessment": "完成一个可以导入文档并进行对话的Web应用雏形", "type": "learning"},
    {"id": 53, "month": "9月", "week": "W8", "phase": "RAG从原理到项目", "date": "2026-09-13", "weekday": "周六", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "项目A：企业知识库RAG问答系统", "assessment": "项目可演示，代码提交GitHub", "type": "assessment"},
    {"id": 54, "month": "9月", "week": "W8", "phase": "RAG从原理到项目", "date": "2026-09-14", "weekday": "周日", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "项目A：企业知识库RAG问答系统", "assessment": "项目可演示，代码提交GitHub", "type": "assessment"},
    {"id": 55, "month": "9月", "week": "W9", "phase": "Agent智能体开发", "date": "2026-09-15", "weekday": "周一", "dayNumber": 39, "theme": "Agent思想与原理", "topics": ["ReAct框架", "思考-行动-观察循环"], "course": {"platform": "DeepLearning.AI", "search": "Functions, Tools and Agents with LangChain", "content": "", "url": "https://www.deeplearning.ai/courses/functions-tools-and-agents-with-langchain/"}, "mastery": "能解释Agent的核心思想", "assessment": "完成课程中的简单Agent示例", "type": "learning"},
    {"id": 56, "month": "9月", "week": "W9", "phase": "Agent智能体开发", "date": "2026-09-16", "weekday": "周二", "dayNumber": 40, "theme": "工具定义与调用", "topics": ["@tool装饰器", "工具列表", "Agent executor"], "course": {"platform": "DeepLearning.AI", "search": "Functions, Tools and Agents with LangChain", "content": "", "url": "https://www.deeplearning.ai/courses/functions-tools-and-agents-with-langchain/"}, "mastery": "能自定义工具并绑定到Agent", "assessment": "创建一个可以查询当前时间的工具", "type": "learning"},
    {"id": 57, "month": "9月", "week": "W9", "phase": "Agent智能体开发", "date": "2026-09-17", "weekday": "周三", "dayNumber": 41, "theme": "构建第一个Agent", "topics": ["使用create_react_agent", "对话型Agent"], "course": {"platform": "LangChain官方文档", "search": "Agent模块", "content": "", "url": "https://python.langchain.com/docs/modules/agents/"}, "mastery": "能创建一个能使用工具的对话Agent", "assessment": "让Agent调用维基百科搜索工具回答问题", "type": "learning"},
    {"id": 58, "month": "9月", "week": "W9", "phase": "Agent智能体开发", "date": "2026-09-18", "weekday": "周四", "dayNumber": 42, "theme": "记忆管理", "topics": ["ConversationBufferMemory", "对话摘要", "Token管理"], "course": {"platform": "LangChain官方文档", "search": "Agent模块", "content": "", "url": "https://python.langchain.com/docs/modules/agents/"}, "mastery": "能让Agent记住对话历史", "assessment": "实现一个能进行多轮对话并记住上下文的Agent", "type": "learning"},
    {"id": 59, "month": "9月", "week": "W9", "phase": "Agent智能体开发", "date": "2026-09-19", "weekday": "周五", "dayNumber": 43, "theme": "多工具组合", "topics": ["搜索+计算器+数据库工具组合调用"], "course": {"platform": "B站", "search": "LangChain Agent 多工具实战", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain%20Agent%20多工具实战"}, "mastery": "能开发一个集成多个工具的Agent", "assessment": "Agent能回答计算GDP增长率这类复合问题", "type": "learning"},
    {"id": 60, "month": "9月", "week": "W9", "phase": "Agent智能体开发", "date": "2026-09-20", "weekday": "周六", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "实现一个带REPL（代码执行）工具的Agent", "assessment": "Agent能解决数学计算问题", "type": "assessment"},
    {"id": 61, "month": "9月", "week": "W9", "phase": "Agent智能体开发", "date": "2026-09-21", "weekday": "周日", "dayNumber": null, "theme": "周考核", "topics": [], "course": null, "mastery": "实现一个带REPL（代码执行）工具的Agent", "assessment": "Agent能解决数学计算问题", "type": "assessment"},
    {"id": 62, "month": "9月", "week": "W10", "phase": "Agent智能体开发", "date": "2026-09-22", "weekday": "周一", "dayNumber": 44, "theme": "高级Agent框架", "topics": ["LangGraph介绍", "StateGraph", "节点与边"], "course": {"platform": "LangGraph官方文档", "search": "", "content": "", "url": "https://langchain-ai.github.io/langgraph/"}, "mastery": "能理解LangGraph与LangChain Agent的区别", "assessment": "运行一个官方的LangGraph示例", "type": "learning"},
    {"id": 63, "month": "9月", "week": "W10", "phase": "Agent智能体开发", "date": "2026-09-23", "weekday": "周二", "dayNumber": 45, "theme": "工作流编排", "topics": ["构建多节点工作流", "条件分支"], "course": {"platform": "LangGraph官方文档", "search": "", "content": "", "url": "https://langchain-ai.github.io/langgraph/"}, "mastery": "能设计一个简单的多步骤工作流", "assessment": "创建一个查询-分析-总结的三步工作流", "type": "learning"},
    {"id": 64, "month": "9月", "week": "W10", "phase": "Agent智能体开发", "date": "2026-09-24", "weekday": "周三", "dayNumber": 46, "theme": "多Agent协作", "topics": ["角色定义", "任务分配", "CrewAI框架入门"], "course": {"platform": "DeepLearning.AI", "search": "Multi AI Agent Systems with crewAI", "content": "", "url": "https://www.deeplearning.ai/courses/multi-ai-agent-systems-with-crewai/"}, "mastery": "能理解多Agent系统设计思路", "assessment": "创建两个Agent协作完成一个任务", "type": "learning"},
    {"id": 65, "month": "9月", "week": "W10", "phase": "Agent智能体开发", "date": "2026-09-25", "weekday": "周四", "dayNumber": 47, "theme": "项目B开发（一）", "topics": ["智能体助理架构设计", "工具封装"], "course": {"platform": "B站", "search": "LangChain智能助理实战", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain智能助理实战"}, "mastery": "能设计一个多工具Agent系统", "assessment": "定义出Agent所需的3个以上工具", "type": "learning"},
    {"id": 66, "month": "9月", "week": "W10", "phase": "Agent智能体开发", "date": "2026-09-26", "weekday": "周五", "dayNumber": 48, "theme": "项目B开发（二）", "topics": ["多轮对话", "错误处理", "前端展示"], "course": {"platform": "B站", "search": "LangChain智能助理实战", "content": "", "url": "https://search.bilibili.com/all?keyword=LangChain智能助理实战"}, "mastery": "能开发出完整的Web智能体应用", "assessment": "Agent能在Web界面中正确调用并展示工具结果", "type": "learning"},
    {"id": 67, "month": "9月", "week": "W10", "phase": "Agent智能体开发", "date": "2026-09-27", "weekday": "周六", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "项目B：多工具智能体助理", "assessment": "项目可演示，代码提交GitHub", "type": "assessment"},
    {"id": 68, "month": "9月", "week": "W10", "phase": "Agent智能体开发", "date": "2026-09-28", "weekday": "周日", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "项目B：多工具智能体助理", "assessment": "项目可演示，代码提交GitHub", "type": "assessment"},
    {"id": 69, "month": "9月", "week": "W11", "phase": "企业级项目与部署", "date": "2026-09-29", "weekday": "周一", "dayNumber": 49, "theme": "项目整合与打磨（一）", "topics": ["Dockerfile编写", "环境变量配置", "依赖管理"], "course": {"platform": "B站", "search": "Docker入门 部署Python应用", "content": "", "url": "https://search.bilibili.com/all?keyword=Docker入门%20部署Python应用"}, "mastery": "能将项目容器化", "assessment": "为项目A编写Dockerfile", "type": "learning"},
    {"id": 70, "month": "9月", "week": "W11", "phase": "企业级项目与部署", "date": "2026-09-30", "weekday": "周二", "dayNumber": 50, "theme": "项目整合与打磨（二）", "topics": ["Docker-Compose多服务编排"], "course": {"platform": "B站", "search": "Docker入门 部署Python应用", "content": "", "url": "https://search.bilibili.com/all?keyword=Docker入门%20部署Python应用"}, "mastery": "能使用Docker-Compose一键启动所有服务", "assessment": "使用Docker-Compose成功启动RAG系统", "type": "learning"},
    {"id": 71, "month": "10月", "week": "W11", "phase": "企业级项目与部署", "date": "2026-10-01", "weekday": "周三", "dayNumber": null, "theme": "国庆假期（机动）", "topics": [], "course": null, "mastery": "-", "assessment": "-", "type": "holiday"},
    {"id": 72, "month": "10月", "week": "W11", "phase": "企业级项目与部署", "date": "2026-10-02", "weekday": "周四", "dayNumber": 51, "theme": "项目部署实战", "topics": ["云服务器选购", "域名解析", "Nginx反向代理"], "course": {"platform": "B站", "search": "云服务器部署FastAPI项目", "content": "", "url": "https://search.bilibili.com/all?keyword=云服务器部署FastAPI项目"}, "mastery": "能将AI应用部署到公网", "assessment": "项目A和B可通过公网IP访问", "type": "learning"},
    {"id": 73, "month": "10月", "week": "W11", "phase": "企业级项目与部署", "date": "2026-10-03", "weekday": "周五", "dayNumber": 52, "theme": "性能测试与优化", "topics": ["并发测试（Locust）", "异步改造", "缓存策略"], "course": {"platform": "搜索", "search": "相关教程", "content": "", "url": ""}, "mastery": "能定位并解决简单的性能瓶颈", "assessment": "对项目接口进行压测，并记录QPS", "type": "learning"},
    {"id": 74, "month": "10月", "week": "W11", "phase": "企业级项目与部署", "date": "2026-10-04", "weekday": "周六", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "完成项目A和B的容器化部署，并录制演示视频", "assessment": "提交演示视频及项目在线链接", "type": "assessment"},
    {"id": 75, "month": "10月", "week": "W11", "phase": "企业级项目与部署", "date": "2026-10-05", "weekday": "周日", "dayNumber": null, "theme": "阶段考核", "topics": [], "course": null, "mastery": "完成项目A和B的容器化部署，并录制演示视频", "assessment": "提交演示视频及项目在线链接", "type": "assessment"}
];

let studyRecords = JSON.parse(localStorage.getItem('studyRecords') || '{}');
let currentCourse = null;
let selectedRating = null;
let currentCalendarDate = new Date();
let currentViewDate = new Date();

function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getCourseByDate(dateStr) {
    return coursesData.find(c => c.date === dateStr);
}

function updateCurrentDate() {
    const options = { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' };
    document.getElementById('currentDate').textContent = currentViewDate.toLocaleDateString('zh-CN', options);
    
    const todayStr = formatDate(new Date());
    const viewDateStr = formatDate(currentViewDate);
    
    const isToday = todayStr === viewDateStr;
    const badge = document.getElementById('todayBadge');
    
    if (isToday) {
        badge.textContent = '📅 今日课程';
    } else {
        badge.textContent = '📅 查看课程';
    }
    
    const totalCourses = coursesData.length;
    const completedCourses = Object.keys(studyRecords).filter(date => studyRecords[date].completed).length;
    const progress = Math.round((completedCourses / totalCourses) * 100);
    document.getElementById('studyProgress').textContent = `学习进度：${progress}%（已完成 ${completedCourses}/${totalCourses} 天）`;
}

function renderTodayCard(course) {
    if (!course) {
        document.getElementById('todayCard').innerHTML = `
            <div class="card-header">
                <span class="card-badge">📅 查看课程</span>
            </div>
            <div class="card-body" style="text-align: center; padding: 40px;">
                <span style="font-size: 48px;">🎉</span>
                <h2 style="margin-top: 16px;">该日期无课程安排</h2>
                <p style="color: var(--text-secondary);">选择其他日期查看课程</p>
            </div>
        `;
        return;
    }

    currentCourse = course;
    
    document.getElementById('phaseTag').textContent = course.phase;
    document.getElementById('themeTitle').textContent = course.theme;
    document.getElementById('weekNumber').textContent = course.week.replace('W', '');
    
    if (course.dayNumber) {
        document.getElementById('dayLabel').textContent = `学习日 ${course.dayNumber}`;
    } else {
        document.getElementById('dayLabel').textContent = course.weekday;
    }

    const topicsList = document.getElementById('topicsList');
    if (course.topics && course.topics.length > 0) {
        topicsList.innerHTML = course.topics.map(t => `<span class="topic-tag">${t}</span>`).join('');
    } else {
        topicsList.innerHTML = '<span class="topic-tag">无细分知识点</span>';
    }

    const courseCard = document.getElementById('courseCard');
    if (course.course) {
        document.getElementById('coursePlatform').textContent = course.course.platform;
        document.getElementById('courseSearch').textContent = course.course.search;
        document.getElementById('courseContent').textContent = course.course.content || '';
        document.getElementById('courseLink').href = course.course.url || '#';
        courseCard.style.display = 'flex';
    } else {
        courseCard.style.display = 'none';
    }

    document.getElementById('masteryText').textContent = course.mastery;
    document.getElementById('assessmentText').textContent = course.assessment;

    const record = studyRecords[course.date];
    const statusText = document.getElementById('statusText');
    const statusIndicator = document.getElementById('statusIndicator');
    const markBtn = document.getElementById('markCompleted');

    if (record && record.completed) {
        statusText.textContent = '已完成';
        statusText.style.color = 'var(--accent-1)';
        statusIndicator.className = 'status-indicator completed';
        markBtn.textContent = '✓ 已完成';
        markBtn.disabled = true;
        markBtn.style.opacity = '0.7';
    } else {
        statusText.textContent = '未开始';
        statusText.style.color = 'var(--text-secondary)';
        statusIndicator.className = 'status-indicator';
        markBtn.innerHTML = '<span>✓</span> 标记已完成';
        markBtn.disabled = false;
        markBtn.style.opacity = '1';
    }
}

function generateCalendar(year, month) {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDay = firstDay.getDay();

    let html = '';
    
    for (let i = 0; i < startDay; i++) {
        html += '<div class="calendar-day other-month"></div>';
    }

    const todayStr = formatDate(new Date());
    const viewDateStr = formatDate(currentViewDate);

    for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const course = getCourseByDate(dateStr);
        const record = studyRecords[dateStr];
        
        let classes = 'calendar-day';
        if (dateStr === todayStr) classes += ' today';
        if (dateStr === viewDateStr) classes += ' has-course';
        if (course) classes += ' has-course';
        if (record && record.completed) classes += ' completed';
        
        html += `<div class="calendar-day ${classes}" data-date="${dateStr}">${day}</div>`;
    }

    document.getElementById('calendarDays').innerHTML = html;
    
    const monthNames = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
    document.getElementById('currentMonth').textContent = `${year}年 ${monthNames[month]}`;

    document.querySelectorAll('.calendar-day').forEach(el => {
        el.addEventListener('click', () => {
            const date = el.dataset.date;
            if (date) {
                const dateParts = date.split('-');
                currentViewDate = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]);
                updateCurrentDate();
                const course = getCourseByDate(date);
                renderTodayCard(course);
            }
        });
    });
}

function updateProgress() {
    const totalCourses = coursesData.length;
    const completedCourses = Object.keys(studyRecords).filter(date => studyRecords[date].completed).length;
    const progress = Math.round((completedCourses / totalCourses) * 100);
    
    document.getElementById('completedDays').textContent = completedCourses;
    document.getElementById('totalDays').textContent = totalCourses;
    document.getElementById('totalProgress').textContent = `${progress}%`;
    
    const circumference = 2 * Math.PI * 45;
    const offset = circumference - (progress / 100) * circumference;
    document.getElementById('totalProgressCircle').style.strokeDashoffset = offset;
    
    document.getElementById('progressBarMini').style.width = `${progress}%`;

    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 365; i++) {
        const date = new Date(today);
        date.setDate(date.getDate() - i);
        const dateStr = formatDate(date);
        if (studyRecords[dateStr] && studyRecords[dateStr].completed) {
            streak++;
        } else if (i > 0) {
            break;
        }
    }
    document.getElementById('streakDays').textContent = streak;

    const phases = {
        'W1-W2': { courses: 12, label: 'W1-W2: Python基础' },
        'W3-W4': { courses: 14, label: 'W3-W4: ML/DL入门' },
        'W5-W6': { courses: 14, label: 'W5-W6: LLM与API' },
        'W7-W8': { courses: 14, label: 'W7-W8: RAG项目' },
        'W9-W10': { courses: 14, label: 'W9-W10: Agent开发' },
        'W11-W23': { courses: 44, label: 'W11-W23: 面试准备' }
    };

    let phaseIndex = 1;
    for (const [key, phase] of Object.entries(phases)) {
        const weekNum = parseInt(key.split('-')[0].replace('W', ''));
        const phaseCourses = coursesData.filter(c => {
            const cWeek = parseInt(c.week.replace('W', ''));
            const endWeek = key.includes('-') ? parseInt(key.split('-')[1].replace('W', '')) : weekNum;
            return cWeek >= weekNum && cWeek <= endWeek;
        });
        
        const completedInPhase = phaseCourses.filter(c => studyRecords[c.date] && studyRecords[c.date].completed).length;
        const phaseProgress = Math.round((completedInPhase / phaseCourses.length) * 100);
        
        const bar = document.getElementById(`phaseBar${phaseIndex}`);
        if (bar) {
            bar.querySelector('.phase-name').textContent = phase.label;
            bar.querySelector('.bar-fill').style.width = `${phaseProgress}%`;
            bar.querySelector('.phase-percent').textContent = `${phaseProgress}%`;
        }
        phaseIndex++;
    }
}

function renderHistory() {
    const historyList = document.getElementById('historyList');
    const records = Object.entries(studyRecords)
        .filter(([_, record]) => record.completed)
        .sort((a, b) => new Date(b[0]) - new Date(a[0]));

    if (records.length === 0) {
        historyList.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">📝</span>
                <p>暂无学习记录，开始你的学习之旅吧！</p>
            </div>
        `;
        return;
    }

    historyList.innerHTML = records.map(([date, record]) => {
        const course = getCourseByDate(date);
        const theme = course ? course.theme : '未知课程';
        const rating = record.rating ? getRatingEmoji(record.rating) : '';
        const notesPreview = record.notes ? record.notes.substring(0, 50) + (record.notes.length > 50 ? '...' : '') : '';
        
        return `
            <div class="history-item" data-date="${date}">
                <div class="history-content">
                    <div class="history-date">${date}</div>
                    <div class="history-theme">${theme}</div>
                    ${notesPreview ? `<div class="history-notes-preview">📝 ${notesPreview}</div>` : ''}
                </div>
                <div class="history-rating">${rating}</div>
                <div class="history-status completed">已完成</div>
            </div>
        `;
    }).join('');

    document.querySelectorAll('.history-item').forEach(item => {
        item.addEventListener('click', () => {
            const date = item.dataset.date;
            openEditModal(date);
        });
    });
}

function getRatingEmoji(rating) {
    const emojis = ['😰', '😕', '😊', '😎', '🚀'];
    return emojis[rating - 1] || '';
}

function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    const icon = document.getElementById('notificationIcon');
    const text = document.getElementById('notificationText');
    
    text.textContent = message;
    notification.className = `notification show ${type}`;
    icon.textContent = type === 'success' ? '✓' : '✕';
    
    setTimeout(() => {
        notification.classList.remove('show');
    }, 3000);
}

let editingDate = null;

function openSelfTestModal() {
    editingDate = currentCourse ? currentCourse.date : null;
    document.getElementById('modalTitle').textContent = '📊 记录学习情况';
    document.getElementById('modalDesc').textContent = '根据学习内容，记录你的掌握程度和学习心得：';
    
    document.getElementById('modalOverlay').classList.add('active');
    selectedRating = null;
    document.getElementById('notesInput').value = '';
    
    const record = editingDate ? studyRecords[editingDate] : null;
    if (record) {
        selectedRating = record.rating;
        document.getElementById('notesInput').value = record.notes || '';
    }
    
    document.querySelectorAll('.rating-option').forEach(option => {
        option.classList.remove('selected');
        if (selectedRating && parseInt(option.dataset.value) === selectedRating) {
            option.classList.add('selected');
        }
        option.addEventListener('click', () => {
            document.querySelectorAll('.rating-option').forEach(o => o.classList.remove('selected'));
            option.classList.add('selected');
            selectedRating = parseInt(option.dataset.value);
        });
    });
}

function openEditModal(date) {
    editingDate = date;
    const course = getCourseByDate(date);
    const record = studyRecords[date];
    
    document.getElementById('modalTitle').textContent = `📝 编辑 ${date} 的记录`;
    document.getElementById('modalDesc').textContent = `课程：${course ? course.theme : '未知'}`;
    
    document.getElementById('modalOverlay').classList.add('active');
    selectedRating = record ? record.rating : null;
    document.getElementById('notesInput').value = record ? record.notes || '' : '';
    
    document.querySelectorAll('.rating-option').forEach(option => {
        option.classList.remove('selected');
        if (selectedRating && parseInt(option.dataset.value) === selectedRating) {
            option.classList.add('selected');
        }
        option.addEventListener('click', () => {
            document.querySelectorAll('.rating-option').forEach(o => o.classList.remove('selected'));
            option.classList.add('selected');
            selectedRating = parseInt(option.dataset.value);
        });
    });
}

function closeModal() {
    document.getElementById('modalOverlay').classList.remove('active');
    editingDate = null;
}

function submitSelfTest() {
    const dateToSave = editingDate || (currentCourse ? currentCourse.date : null);
    
    if (!dateToSave) {
        showNotification('请先选择日期', 'error');
        return;
    }

    const notes = document.getElementById('notesInput').value;
    
    if (!studyRecords[dateToSave]) {
        studyRecords[dateToSave] = {};
    }
    
    if (selectedRating) {
        studyRecords[dateToSave].rating = selectedRating;
    }
    if (notes) {
        studyRecords[dateToSave].notes = notes;
    }
    studyRecords[dateToSave].completed = true;
    studyRecords[dateToSave].timestamp = Date.now();

    localStorage.setItem('studyRecords', JSON.stringify(studyRecords));
    
    // 同步到Firestore
    syncStudyRecordToFirestore(dateToSave, studyRecords[dateToSave]);
    
    closeModal();
    
    if (currentCourse && currentCourse.date === dateToSave) {
        renderTodayCard(currentCourse);
    }
    updateProgress();
    renderHistory();
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
    
    showNotification('学习记录已保存！');
}

function markCompleted() {
    if (!currentCourse) return;

    if (!studyRecords[currentCourse.date]) {
        studyRecords[currentCourse.date] = {};
    }
    studyRecords[currentCourse.date].completed = true;
    studyRecords[currentCourse.date].timestamp = Date.now();
    
    localStorage.setItem('studyRecords', JSON.stringify(studyRecords));
    
    // 同步到Firestore
    syncStudyRecordToFirestore(currentCourse.date, studyRecords[currentCourse.date]);
    
    renderTodayCard(currentCourse);
    updateProgress();
    renderHistory();
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
    
    showNotification('已标记为完成！');
}

// 标记为未完成
function markIncomplete() {
    if (!currentCourse) return;

    if (!studyRecords[currentCourse.date]) {
        studyRecords[currentCourse.date] = {};
    }
    studyRecords[currentCourse.date].completed = false;
    studyRecords[currentCourse.date].timestamp = Date.now();
    
    localStorage.setItem('studyRecords', JSON.stringify(studyRecords));
    
    // 同步到Firestore
    syncStudyRecordToFirestore(currentCourse.date, studyRecords[currentCourse.date]);
    
    renderTodayCard(currentCourse);
    updateProgress();
    renderHistory();
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
    
    showNotification('已标记为未完成！');
}

function prevMonth() {
    currentCalendarDate.setMonth(currentCalendarDate.getMonth() - 1);
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
}

function nextMonth() {
    currentCalendarDate.setMonth(currentCalendarDate.getMonth() + 1);
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
}

function prevDay() {
    currentViewDate.setDate(currentViewDate.getDate() - 1);
    updateCurrentDate();
    const dateStr = formatDate(currentViewDate);
    const course = getCourseByDate(dateStr);
    renderTodayCard(course);
    
    currentCalendarDate = new Date(currentViewDate);
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
}

function goToToday() {
    currentViewDate = new Date();
    updateCurrentDate();
    const dateStr = formatDate(currentViewDate);
    const course = getCourseByDate(dateStr);
    renderTodayCard(course);
    
    currentCalendarDate = new Date(currentViewDate);
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
}

document.addEventListener('DOMContentLoaded', () => {
    console.log('DOMContentLoaded - 开始初始化...');
    
    updateCurrentDate();
    console.log('DOMContentLoaded - updateCurrentDate完成');
    
    const todayStr = formatDate(new Date());
    const todayCourse = getCourseByDate(todayStr);
    renderTodayCard(todayCourse);
    console.log('DOMContentLoaded - renderTodayCard完成');
    
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
    updateProgress();
    renderHistory();
    console.log('DOMContentLoaded - 日历和进度更新完成');
    
    document.getElementById('prevDayBtn').addEventListener('click', prevDay);
    document.getElementById('todayBtn').addEventListener('click', goToToday);
    document.getElementById('prevMonth').addEventListener('click', prevMonth);
    document.getElementById('nextMonth').addEventListener('click', nextMonth);
    document.getElementById('markCompleted').addEventListener('click', markCompleted);
    document.getElementById('markIncomplete').addEventListener('click', markIncomplete);
    document.getElementById('openSelfTest').addEventListener('click', openSelfTestModal);
    document.getElementById('closeModal').addEventListener('click', closeModal);
    document.getElementById('cancelTest').addEventListener('click', closeModal);
    document.getElementById('submitTest').addEventListener('click', submitSelfTest);
    console.log('DOMContentLoaded - 课程事件绑定完成');
    
    document.getElementById('modalOverlay').addEventListener('click', (e) => {
        if (e.target === document.getElementById('modalOverlay')) {
            closeModal();
        }
    });

    // 初始化Firebase - 添加延迟等待SDK加载
    setTimeout(() => {
        initFirebase();
        console.log('DOMContentLoaded - Firebase初始化完成');
    }, 500);
    
    // 绑定认证事件
    console.log('DOMContentLoaded - 开始绑定认证事件');
    document.getElementById('authBtn').addEventListener('click', openAuthModal);
    document.getElementById('closeAuthModal').addEventListener('click', closeAuthModal);
    document.getElementById('loginTab').addEventListener('click', () => switchAuthTab('login'));
    document.getElementById('registerTab').addEventListener('click', () => switchAuthTab('register'));
    document.getElementById('submitLogin').addEventListener('click', () => {
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;
        login(email, password);
    });
    document.getElementById('submitRegister').addEventListener('click', () => {
        const email = document.getElementById('registerEmail').value;
        const password = document.getElementById('registerPassword').value;
        const confirmPassword = document.getElementById('registerConfirmPassword').value;
        
        if (password !== confirmPassword) {
            showNotification('两次输入的密码不一致！', 'error');
            return;
        }
        
        if (password.length < 6) {
            showNotification('密码至少需要6位！', 'error');
            return;
        }
        
        register(email, password);
    });
    
    // 点击模态框外部关闭
    document.getElementById('authModalOverlay').addEventListener('click', (e) => {
        if (e.target === document.getElementById('authModalOverlay')) {
            closeAuthModal();
        }
    });
    
    // 监听认证状态变化
    onAuthStateChanged((user) => {
        if (user) {
            // 用户已登录，同步数据
            syncDataFromFirestore();
        }
    });

    // 初始化知识库
    initKnowledgeBase();
    
    // 初始化课程表上传功能
    initUploadSchedule();
});

// ==================== RAG知识库功能 ====================

// API配置 - 仅使用DeepSeek API
let apiConfig = {
    deepseekApiKey: localStorage.getItem('deepseekApiKey') || ''
};

// IndexedDB数据库名称和版本
const DB_NAME = 'KnowledgeDB';
const DB_VERSION = 1;
const STORE_NAME = 'knowledge';

// 打开数据库
function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
                store.createIndex('createdAt', 'createdAt', { unique: false });
            }
        };
        
        request.onsuccess = (event) => {
            resolve(event.target.result);
        };
        
        request.onerror = (event) => {
            reject(event.target.error);
        };
    });
}

// 保存知识条目
async function saveKnowledge(knowledge) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.put(knowledge);
        
        request.onsuccess = () => {
            resolve(request.result);
        };
        
        request.onerror = () => {
            reject(request.error);
        };
    });
}

// 获取所有知识条目
async function getAllKnowledge() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();
        
        request.onsuccess = () => {
            resolve(request.result.sort((a, b) => b.createdAt - a.createdAt));
        };
        
        request.onerror = () => {
            reject(request.error);
        };
    });
}

// 删除知识条目
async function deleteKnowledge(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.delete(id);
        
        request.onsuccess = () => {
            resolve();
        };
        
        request.onerror = () => {
            reject(request.error);
        };
    });
}

// 获取单个知识条目
async function getKnowledgeById(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(id);
        
        request.onsuccess = () => {
            resolve(request.result);
        };
        
        request.onerror = () => {
            reject(request.error);
        };
    });
}

// ==================== Embedding API ====================

// 使用DeepSeek API获取向量
async function getEmbedding(text) {
    if (!apiConfig.deepseekApiKey) {
        // 如果没有配置DeepSeek API Key，使用简单的哈希作为向量（仅用于演示）
        return generateSimpleEmbedding(text);
    }
    
    try {
        const response = await fetch('https://api.deepseek.com/v1/embeddings', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiConfig.deepseekApiKey}`
            },
            body: JSON.stringify({
                model: 'deepseek-chat',
                input: text
            })
        });
        
        const data = await response.json();
        if (data.data && data.data[0] && data.data[0].embedding) {
            return data.data[0].embedding;
        }
        throw new Error('获取Embedding失败');
    } catch (error) {
        console.error('DeepSeek Embedding API调用失败:', error);
        return generateSimpleEmbedding(text);
    }
}

// 简单的哈希向量生成（备用方案）
function generateSimpleEmbedding(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        hash = ((hash << 5) - hash) + text.charCodeAt(i);
        hash |= 0;
    }
    
    // 生成128维的伪向量
    const vector = [];
    for (let i = 0; i < 128; i++) {
        hash = ((hash << 5) - hash) + i;
        vector.push((hash % 1000) / 1000);
    }
    return vector;
}

// ==================== 向量相似度计算 ====================

// 计算余弦相似度
function cosineSimilarity(vec1, vec2) {
    if (!vec1 || !vec2 || vec1.length !== vec2.length) return 0;
    
    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;
    
    for (let i = 0; i < vec1.length; i++) {
        dotProduct += vec1[i] * vec2[i];
        norm1 += vec1[i] * vec1[i];
        norm2 += vec2[i] * vec2[i];
    }
    
    const magnitude1 = Math.sqrt(norm1);
    const magnitude2 = Math.sqrt(norm2);
    
    if (magnitude1 === 0 || magnitude2 === 0) return 0;
    
    return dotProduct / (magnitude1 * magnitude2);
}

// 向量检索
async function semanticSearch(query, topK = 5) {
    const allKnowledge = await getAllKnowledge();
    if (allKnowledge.length === 0) return [];
    
    const queryEmbedding = await getEmbedding(query);
    
    const results = allKnowledge.map(item => {
        const similarity = cosineSimilarity(queryEmbedding, item.embedding || []);
        return { ...item, similarity };
    }).filter(item => item.similarity > 0.1) // 过滤低相似度
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
    
    return results;
}

// 关键词搜索
async function keywordSearch(query, topK = 5) {
    const allKnowledge = await getAllKnowledge();
    if (allKnowledge.length === 0) return [];
    
    const lowerQuery = query.toLowerCase();
    
    const results = allKnowledge.map(item => {
        const text = (item.title + ' ' + item.content).toLowerCase();
        const score = text.includes(lowerQuery) ? 1 : 0;
        return { ...item, similarity: score };
    }).filter(item => item.similarity > 0)
      .slice(0, topK);
    
    return results;
}

// ==================== LLM API ====================

// 使用DeepSeek API生成回答
async function generateAnswer(query, contextDocs) {
    if (!apiConfig.deepseekApiKey) {
        return {
            answer: '请先配置DeepSeek API Key以启用AI回答功能。',
            sources: []
        };
    }
    
    // 构建上下文
    const context = contextDocs.map((doc, index) => {
        return `【知识${index + 1}】标题：${doc.title}\n内容：${doc.content.substring(0, 500)}`;
    }).join('\n\n');
    
    const prompt = `你是一个专业的AI学习助手。请根据以下知识库内容，回答用户的问题。

知识库内容：
${context}

用户问题：${query}

要求：
1. 优先使用知识库中的信息进行回答
2. 如果知识库中没有相关内容，请明确说明
3. 回答要简洁明了，易于理解
4. 如果引用了知识库内容，请在回答中标注来源`;
    
    try {
        const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiConfig.deepseekApiKey}`
            },
            body: JSON.stringify({
                model: 'deepseek-chat',
                messages: [
                    { role: 'system', content: '你是一个专业的AI学习助手，擅长根据知识库内容回答问题。' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.7,
                max_tokens: 1000
            })
        });
        
        const data = await response.json();
        if (data.choices && data.choices[0] && data.choices[0].message) {
            return {
                answer: data.choices[0].message.content,
                sources: contextDocs.map(doc => doc.title)
            };
        }
        throw new Error('LLM API返回格式错误');
    } catch (error) {
        console.error('LLM API调用失败:', error);
        return {
            answer: `AI回答生成失败：${error.message}`,
            sources: []
        };
    }
}

// ==================== UI功能 ====================

// 初始化知识库
async function initKnowledgeBase() {
    // 加载API配置
    document.getElementById('deepseekApiKey').value = apiConfig.deepseekApiKey;
    
    // 渲染知识库列表
    await renderKnowledgeList();
    
    // 绑定事件
    document.getElementById('toggleApiConfig').addEventListener('click', toggleApiConfig);
    document.getElementById('saveApiKeys').addEventListener('click', saveApiKeys);
    document.getElementById('addKnowledgeBtn').addEventListener('click', openAddKnowledgeModal);
    document.getElementById('closeKnowledgeModal').addEventListener('click', closeKnowledgeModal);
    document.getElementById('cancelKnowledgeBtn').addEventListener('click', closeKnowledgeModal);
    document.getElementById('saveKnowledgeBtn').addEventListener('click', handleSaveKnowledge);
    document.getElementById('searchBtn').addEventListener('click', handleSearch);
    document.getElementById('knowledgeSearchInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleSearch();
    });
    document.getElementById('exportExcelBtn').addEventListener('click', exportToExcel);
    
    // 点击模态框外部关闭
    document.getElementById('knowledgeModalOverlay').addEventListener('click', (e) => {
        if (e.target === document.getElementById('knowledgeModalOverlay')) {
            closeKnowledgeModal();
        }
    });
}

// 切换API配置显示
function toggleApiConfig() {
    const form = document.getElementById('apiConfigForm');
    form.classList.toggle('active');
}

// 保存API配置
function saveApiKeys() {
    apiConfig.deepseekApiKey = document.getElementById('deepseekApiKey').value;
    
    localStorage.setItem('deepseekApiKey', apiConfig.deepseekApiKey);
    
    showNotification('API配置已保存！');
    toggleApiConfig();
}

// 打开添加知识模态框
function openAddKnowledgeModal() {
    document.getElementById('knowledgeModalTitle').textContent = '📝 添加新知识';
    document.getElementById('knowledgeTitle').value = '';
    document.getElementById('knowledgeContent').value = '';
    document.getElementById('knowledgeTags').value = '';
    document.getElementById('knowledgeSource').value = '';
    document.getElementById('knowledgeModalOverlay').classList.add('active');
}

// 关闭知识模态框
function closeKnowledgeModal() {
    document.getElementById('knowledgeModalOverlay').classList.remove('active');
}

// 处理保存知识
async function handleSaveKnowledge() {
    const title = document.getElementById('knowledgeTitle').value.trim();
    const content = document.getElementById('knowledgeContent').value.trim();
    const tags = document.getElementById('knowledgeTags').value.split(',').map(t => t.trim()).filter(t => t);
    const source = document.getElementById('knowledgeSource').value.trim();
    
    if (!title || !content) {
        showNotification('请填写标题和内容！', 'error');
        return;
    }
    
    // 生成向量
    const embedding = await getEmbedding(title + ' ' + content);
    
    const knowledge = {
        id: Date.now().toString(),
        title,
        content,
        tags,
        source,
        embedding,
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
    
    await saveKnowledge(knowledge);
    
    closeKnowledgeModal();
    await renderKnowledgeList();
    showNotification('知识已添加！');
}

// 渲染知识库列表
async function renderKnowledgeList() {
    const list = document.getElementById('knowledgeList');
    const count = document.getElementById('knowledgeCount');
    const knowledge = await getAllKnowledge();
    
    count.textContent = `${knowledge.length} 条记录`;
    
    if (knowledge.length === 0) {
        list.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">📚</span>
                <p>暂无知识记录，点击上方按钮添加</p>
            </div>
        `;
        return;
    }
    
    list.innerHTML = knowledge.map(item => `
        <div class="knowledge-item">
            <div class="knowledge-item-header">
                <span class="knowledge-item-title">${item.title}</span>
                <div class="knowledge-item-actions">
                    <button class="knowledge-action-btn" onclick="deleteKnowledgeItem('${item.id}')" title="删除">🗑️</button>
                </div>
            </div>
            <div class="knowledge-item-content">${item.content}</div>
            <div class="knowledge-item-tags">
                ${item.tags.map(tag => `<span class="knowledge-tag">${tag}</span>`).join('')}
            </div>
            <div class="knowledge-item-meta">
                ${item.source ? `<a href="${item.source}" target="_blank" style="color: var(--accent-4); text-decoration: none;">🔗 来源</a>` : ''}
                <span style="margin-left: 0.5rem;">${new Date(item.createdAt).toLocaleDateString('zh-CN')}</span>
            </div>
        </div>
    `).join('');
}

// 删除知识条目
async function deleteKnowledgeItem(id) {
    if (confirm('确定要删除这条知识吗？')) {
        await deleteKnowledge(id);
        await renderKnowledgeList();
        showNotification('知识已删除！');
    }
}

// 处理搜索
async function handleSearch() {
    const query = document.getElementById('knowledgeSearchInput').value.trim();
    if (!query) {
        showNotification('请输入搜索内容！', 'error');
        return;
    }
    
    const useSemantic = document.getElementById('useSemanticSearch').checked;
    const useAiAnswer = document.getElementById('useAiAnswer').checked;
    
    // 显示搜索结果区域
    const resultsSection = document.getElementById('searchResults');
    resultsSection.innerHTML = '<div class="loading-spinner" style="margin: 1rem auto; display: block;"></div>';
    
    // 执行搜索
    const results = useSemantic ? await semanticSearch(query) : await keywordSearch(query);
    
    // 渲染搜索结果
    renderSearchResults(results);
    
    // 如果启用AI回答
    if (useAiAnswer && results.length > 0) {
        await renderAiAnswer(query, results);
    } else if (useAiAnswer && results.length === 0) {
        document.getElementById('aiAnswerSection').style.display = 'none';
    }
    
    // 保存搜索历史
    saveSearchHistory(query, results.length, useSemantic, useAiAnswer);
}

// 保存搜索历史
function saveSearchHistory(query, resultCount, useSemantic, useAiAnswer) {
    const searchHistory = JSON.parse(localStorage.getItem('searchHistory') || '[]');
    
    const record = {
        id: Date.now().toString(),
        query: query,
        resultCount: resultCount,
        searchType: useSemantic ? '语义搜索' : '关键词搜索',
        aiAnswer: useAiAnswer,
        timestamp: Date.now()
    };
    
    searchHistory.unshift(record);
    
    // 只保留最近100条搜索记录
    if (searchHistory.length > 100) {
        searchHistory.pop();
    }
    
    localStorage.setItem('searchHistory', JSON.stringify(searchHistory));
}

// 渲染搜索结果
function renderSearchResults(results) {
    const container = document.getElementById('searchResults');
    
    if (results.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">🔍</span>
                <p>未找到匹配的知识内容</p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = results.map(item => `
        <div class="search-result-item" onclick="viewKnowledge('${item.id}')">
            <div class="search-result-title">${item.title}</div>
            <div class="search-result-content">${item.content}</div>
            <div class="search-result-score">相似度: ${(item.similarity * 100).toFixed(1)}%</div>
        </div>
    `).join('');
}

// 查看知识详情
async function viewKnowledge(id) {
    const knowledge = await getKnowledgeById(id);
    if (!knowledge) return;
    
    document.getElementById('knowledgeModalTitle').textContent = '📝 编辑知识';
    document.getElementById('knowledgeTitle').value = knowledge.title;
    document.getElementById('knowledgeContent').value = knowledge.content;
    document.getElementById('knowledgeTags').value = knowledge.tags.join(', ');
    document.getElementById('knowledgeSource').value = knowledge.source || '';
    document.getElementById('knowledgeModalOverlay').classList.add('active');
    
    // 修改保存按钮行为以支持编辑
    const saveBtn = document.getElementById('saveKnowledgeBtn');
    saveBtn.onclick = async () => {
        const title = document.getElementById('knowledgeTitle').value.trim();
        const content = document.getElementById('knowledgeContent').value.trim();
        const tags = document.getElementById('knowledgeTags').value.split(',').map(t => t.trim()).filter(t => t);
        const source = document.getElementById('knowledgeSource').value.trim();
        
        if (!title || !content) {
            showNotification('请填写标题和内容！', 'error');
            return;
        }
        
        const embedding = await getEmbedding(title + ' ' + content);
        
        const updatedKnowledge = {
            ...knowledge,
            title,
            content,
            tags,
            source,
            embedding,
            updatedAt: Date.now()
        };
        
        await saveKnowledge(updatedKnowledge);
        
        closeKnowledgeModal();
        await renderKnowledgeList();
        showNotification('知识已更新！');
        
        // 恢复保存按钮行为
        saveBtn.onclick = handleSaveKnowledge;
    };
}

// 渲染AI回答
async function renderAiAnswer(query, results) {
    const section = document.getElementById('aiAnswerSection');
    const content = document.getElementById('aiAnswerContent');
    const sourceList = document.getElementById('sourceList');
    
    section.style.display = 'block';
    content.innerHTML = '<div class="loading-spinner"></div><p>AI正在思考中...</p>';
    
    const result = await generateAnswer(query, results);
    
    content.innerHTML = result.answer.replace(/\n/g, '<br>');
    sourceList.innerHTML = result.sources.map(source => `<li>${source}</li>`).join('');
}

// ==================== Excel导出功能 ====================

// 获取评分文字
function getRatingText(rating) {
    const texts = ['完全不懂', '不太理解', '基本掌握', '熟练掌握', '精通运用'];
    return rating ? texts[rating - 1] : '未评分';
}

// 导出Excel
async function exportToExcel() {
    // 收集数据
    const studyRecords = JSON.parse(localStorage.getItem('studyRecords') || '{}');
    const searchHistory = JSON.parse(localStorage.getItem('searchHistory') || '[]');
    const knowledge = await getAllKnowledge();
    
    // 转换学习记录数据
    const studyData = Object.entries(studyRecords)
        .filter(([_, record]) => record.completed)
        .map(([date, record]) => {
            const course = getCourseByDate(date);
            return {
                '日期': date,
                '课程主题': course ? course.theme : '未知课程',
                '掌握程度': getRatingText(record.rating),
                '学习笔记': record.notes || '',
                '完成时间': record.timestamp ? new Date(record.timestamp).toLocaleString('zh-CN') : ''
            };
        })
        .sort((a, b) => new Date(b['日期']) - new Date(a['日期']));
    
    // 转换搜索历史数据
    const searchData = searchHistory.map(record => ({
        '搜索时间': new Date(record.timestamp).toLocaleString('zh-CN'),
        '搜索关键词': record.query,
        '搜索类型': record.searchType,
        '匹配结果数': record.resultCount,
        'AI回答': record.aiAnswer ? '是' : '否'
    }));
    
    // 转换知识库数据
    const knowledgeData = knowledge.map(item => ({
        '标题': item.title,
        '内容': item.content,
        '标签': item.tags.join(', '),
        '来源': item.source || '',
        '创建时间': new Date(item.createdAt).toLocaleString('zh-CN'),
        '更新时间': new Date(item.updatedAt).toLocaleString('zh-CN')
    }));
    
    // 创建工作簿
    const wb = XLSX.utils.book_new();
    
    // 添加学习记录Sheet
    if (studyData.length > 0) {
        const studyWs = XLSX.utils.json_to_sheet(studyData);
        XLSX.utils.book_append_sheet(wb, studyWs, '学习记录');
    } else {
        // 空Sheet
        const emptyStudyWs = XLSX.utils.aoa_to_sheet([['暂无学习记录']]);
        XLSX.utils.book_append_sheet(wb, emptyStudyWs, '学习记录');
    }
    
    // 添加搜索历史Sheet
    if (searchData.length > 0) {
        const searchWs = XLSX.utils.json_to_sheet(searchData);
        XLSX.utils.book_append_sheet(wb, searchWs, '搜索历史');
    } else {
        const emptySearchWs = XLSX.utils.aoa_to_sheet([['暂无搜索记录']]);
        XLSX.utils.book_append_sheet(wb, emptySearchWs, '搜索历史');
    }
    
    // 添加知识库Sheet
    if (knowledgeData.length > 0) {
        const knowledgeWs = XLSX.utils.json_to_sheet(knowledgeData);
        XLSX.utils.book_append_sheet(wb, knowledgeWs, '知识库');
    } else {
        const emptyKnowledgeWs = XLSX.utils.aoa_to_sheet([['暂无知识记录']]);
        XLSX.utils.book_append_sheet(wb, emptyKnowledgeWs, '知识库');
    }
    
    // 设置列宽
    const sheets = ['学习记录', '搜索历史', '知识库'];
    sheets.forEach(sheetName => {
        const ws = wb.Sheets[sheetName];
        if (ws) {
            const range = XLSX.utils.decode_range(ws['!ref']);
            for (let i = 0; i <= range.c; i++) {
                const colLetter = XLSX.utils.encode_col(i);
                ws[`${colLetter}1`].s = {
                    font: { bold: true },
                    fill: { fgColor: { rgb: 'E9E0D4' } },
                    alignment: { horizontal: 'center', wrapText: true }
                };
                ws[`!cols`] = ws[`!cols`] || [];
                ws[`!cols`][i] = { wch: 20 };
            }
        }
    });
    
    // 导出文件
    const fileName = '用户XUN使用数据记录表.xlsx';
    XLSX.writeFile(wb, fileName);
    
    showNotification('Excel文件已导出！');
}

// ==================== 课程表上传功能 ====================

let parsedCourses = [];

// 打开上传课程表模态框
function openUploadScheduleModal() {
    document.getElementById('uploadScheduleModalOverlay').classList.add('active');
    resetUploadState();
}

// 关闭上传课程表模态框
function closeUploadScheduleModal() {
    document.getElementById('uploadScheduleModalOverlay').classList.remove('active');
    resetUploadState();
}

// 重置上传状态
function resetUploadState() {
    document.getElementById('uploadArea').style.display = 'block';
    document.getElementById('fileList').style.display = 'none';
    document.getElementById('uploadLoading').style.display = 'none';
    document.getElementById('uploadResult').style.display = 'none';
    document.getElementById('scheduleFileInput').value = '';
    document.getElementById('selectedFiles').innerHTML = '';
    document.getElementById('resultCourses').innerHTML = '';
    parsedCourses = [];
}

// 解析文件内容
async function parseFile(file) {
    const extension = file.name.split('.').pop().toLowerCase();
    
    try {
        switch (extension) {
            case 'xlsx':
            case 'xls':
            case 'csv':
                return await parseExcel(file);
            case 'docx':
            case 'doc':
                return await parseWord(file);
            case 'pdf':
                return await parsePDF(file);
            case 'txt':
                return await parseText(file);
            case 'jpg':
            case 'jpeg':
            case 'png':
            case 'gif':
                return await parseImage(file);
            default:
                return await parseText(file);
        }
    } catch (error) {
        console.error('解析文件失败:', error);
        return null;
    }
}

// 解析Excel文件
async function parseExcel(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                
                let text = '';
                workbook.SheetNames.forEach(sheetName => {
                    const worksheet = workbook.Sheets[sheetName];
                    text += XLSX.utils.sheet_to_csv(worksheet) + '\n\n';
                });
                
                resolve(text);
            } catch (error) {
                reject(error);
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

// 解析Word文件
async function parseWord(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const arrayBuffer = e.target.result;
                const result = await mammoth.extractRawText({ arrayBuffer });
                resolve(result.value);
            } catch (error) {
                reject(error);
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

// 解析PDF文件（使用AI进行文本提取）
async function parsePDF(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                // 将PDF转换为base64，准备发送给AI
                const base64Data = e.target.result.split(',')[1];
                
                // 由于没有pdf.js，我们将PDF数据发送给AI进行解析
                // 先返回一个提示，告诉用户我们会尝试使用AI解析
                resolve(`[PDF文件：${file.name}]\n\n提示：PDF文件需要AI进行解析。建议上传Excel、Word或文本格式的课程表，识别效果更好。\n\n文件大小：${(file.size / 1024).toFixed(1)} KB\n\n请手动输入课程表内容：`);
            } catch (error) {
                reject(error);
            }
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// 解析文本文件
async function parseText(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            resolve(e.target.result);
        };
        reader.onerror = reject;
        reader.readAsText(file);
    });
}

// 解析图片文件（OCR）
async function parseImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            // 使用简单的图片转文本（由于Tesseract.js体积较大，这里使用简化方案）
            // 在实际应用中，应该使用Tesseract.js进行OCR识别
            // 这里先返回一个提示，告诉用户需要上传可识别的文本格式
            resolve(`[图片文件：${file.name}]\n\n提示：图片格式的课程表需要OCR识别，建议上传Excel、Word或PDF格式的课程表，识别效果更好。\n\n请手动输入课程表内容：`);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// 使用AI解析课程表文本
async function parseScheduleWithAI(text) {
    if (!apiConfig.deepseekApiKey) {
        showNotification('请先配置DeepSeek API Key！', 'error');
        return null;
    }
    
    // 获取现有课程表数据结构作为参考
    const sampleCourse = coursesData[0];
    const schema = JSON.stringify(sampleCourse, null, 2);
    
    const prompt = `你是一个课程表解析专家。请根据以下文本内容，提取课程信息并转换为结构化的JSON数组。

文本内容：
${text}

目标格式（参考）：
${schema}

要求：
1. 识别日期（格式：YYYY-MM-DD）、星期、课程主题、学习内容、掌握程度等信息
2. 如果文本中没有明确的日期，可以根据内容推断或留空
3. 返回纯JSON数组，不要包含其他文字
4. 确保JSON格式正确，日期字段使用字符串格式`;
    
    try {
        const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiConfig.deepseekApiKey}`
            },
            body: JSON.stringify({
                model: 'deepseek-chat',
                messages: [
                    { role: 'system', content: '你是一个课程表解析专家，擅长从各种格式的文本中提取结构化的课程信息。' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.3,
                max_tokens: 3000
            })
        });
        
        const data = await response.json();
        if (data.choices && data.choices[0] && data.choices[0].message) {
            const result = data.choices[0].message.content;
            // 提取JSON部分
            const jsonMatch = result.match(/\[.*\]/s);
            if (jsonMatch) {
                return JSON.parse(jsonMatch[0]);
            }
            return JSON.parse(result);
        }
        throw new Error('AI返回格式错误');
    } catch (error) {
        console.error('AI解析失败:', error);
        showNotification(`AI解析失败：${error.message}`, 'error');
        return null;
    }
}

// 处理文件上传
async function handleFileUpload(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    
    // 显示文件列表
    const fileList = document.getElementById('selectedFiles');
    fileList.innerHTML = Array.from(files).map(file => 
        `<li>📄 ${file.name} (${(file.size / 1024).toFixed(1)} KB)</li>`
    ).join('');
    
    document.getElementById('uploadArea').style.display = 'none';
    document.getElementById('fileList').style.display = 'block';
    document.getElementById('uploadLoading').style.display = 'block';
    
    // 解析所有文件
    let allText = '';
    for (const file of files) {
        document.getElementById('loadingText').textContent = `正在解析：${file.name}...`;
        const text = await parseFile(file);
        if (text) {
            allText += text + '\n\n';
        }
    }
    
    // 使用AI解析
    document.getElementById('loadingText').textContent = 'AI正在分析课程表...';
    const courses = await parseScheduleWithAI(allText);
    
    if (courses && courses.length > 0) {
        parsedCourses = courses;
        renderUploadResult(courses);
    } else {
        showNotification('未能解析出课程表数据，请检查文件内容', 'error');
        document.getElementById('uploadArea').style.display = 'block';
    }
    
    document.getElementById('uploadLoading').style.display = 'none';
}

// 渲染上传结果
function renderUploadResult(courses) {
    document.getElementById('fileList').style.display = 'none';
    document.getElementById('uploadResult').style.display = 'block';
    
    const resultCourses = document.getElementById('resultCourses');
    resultCourses.innerHTML = courses.map((course, index) => `
        <div class="result-course-item">
            <div class="result-course-date">📅 ${course.date || '未指定日期'} ${course.weekday ? `(${course.weekday})` : ''}</div>
            <div class="result-course-theme">📚 ${course.theme || '未指定主题'}</div>
            ${course.topics && course.topics.length > 0 ? `
            <div class="result-course-topics">
                ${course.topics.map(topic => `<span class="result-course-topic">${topic}</span>`).join('')}
            </div>
            ` : ''}
            ${course.mastery ? `<div class="result-course-theme" style="font-size: 0.75rem;">🎯 ${course.mastery}</div>` : ''}
        </div>
    `).join('');
}

// 确认导入课程表
function confirmUploadSchedule() {
    if (parsedCourses.length === 0) {
        showNotification('没有可导入的课程数据', 'error');
        return;
    }
    
    // 合并到现有课程表
    // 先移除相同日期的课程
    const existingDates = new Set(coursesData.map(c => c.date));
    
    parsedCourses.forEach(course => {
        // 如果日期已存在，替换；否则添加
        const existingIndex = coursesData.findIndex(c => c.date === course.date);
        
        // 确保课程有必要的字段
        const newCourse = {
            id: Date.now() + Math.random(),
            month: course.month || '',
            week: course.week || '',
            phase: course.phase || '',
            date: course.date || '',
            weekday: course.weekday || '',
            dayNumber: course.dayNumber || null,
            theme: course.theme || '',
            topics: course.topics || [],
            course: course.course || null,
            mastery: course.mastery || '',
            assessment: course.assessment || '',
            type: course.type || 'learning'
        };
        
        if (existingIndex >= 0) {
            coursesData[existingIndex] = newCourse;
        } else {
            coursesData.push(newCourse);
        }
    });
    
    // 按日期排序
    coursesData.sort((a, b) => new Date(a.date) - new Date(b.date));
    
    // 更新UI
    const todayStr = formatDate(new Date());
    const todayCourse = getCourseByDate(todayStr);
    renderTodayCard(todayCourse);
    generateCalendar(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth());
    
    closeUploadScheduleModal();
    showNotification(`成功导入 ${parsedCourses.length} 条课程！`);
}

// 初始化上传功能
function initUploadSchedule() {
    document.getElementById('uploadScheduleBtn').addEventListener('click', openUploadScheduleModal);
    document.getElementById('closeUploadScheduleModal').addEventListener('click', closeUploadScheduleModal);
    document.getElementById('cancelUpload').addEventListener('click', closeUploadScheduleModal);
    document.getElementById('confirmUpload').addEventListener('click', confirmUploadSchedule);
    document.getElementById('scheduleFileInput').addEventListener('change', handleFileUpload);
    
    // 点击上传区域触发文件选择
    document.getElementById('uploadArea').addEventListener('click', () => {
        document.getElementById('scheduleFileInput').click();
    });
    
    // 拖拽支持
    const uploadArea = document.getElementById('uploadArea');
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    
    uploadArea.addEventListener('dragleave', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
    });
    
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            const fileInput = document.getElementById('scheduleFileInput');
            fileInput.files = files;
            handleFileUpload({ target: { files } });
        }
    });
}