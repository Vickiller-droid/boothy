const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');

test('preview rejects pilot Firebase registration and incorrect compiled APK identities',()=>{
const code=`import runpy, copy
cloud=runpy.run_path('scripts/verify-boothy-firebase.py')['verify']
identity=runpy.run_path('scripts/verify-boothy-identity.py')['verify']
sha='ab'*20
client={'client_info':{'mobilesdk_app_id':'fixture','android_client_info':{'package_name':'dev.boothy.preview'}},'api_key':[{'current_key':'fixture'}],'oauth_client':[{'client_type':3,'client_id':'fixture'},{'client_type':1,'client_id':'fixture','android_info':{'package_name':'dev.boothy.preview','certificate_hash':sha}}]}
config={'project_info':{'project_id':'boothy-513507'},'client':[client]}
cert='Signer #1 certificate SHA-1 digest: '+sha
cloud(config,cert,'dev.boothy.preview')
def rejects(fn,*args):
 try: fn(*args)
 except ValueError: return
 raise AssertionError('unsafe identity accepted')
rejects(cloud,config,cert,'dev.boothy.app')
c=copy.deepcopy(config);c['client'][0]['oauth_client'][1]['android_info']['package_name']='dev.boothy.app'
rejects(cloud,c,cert,'dev.boothy.preview')
rejects(cloud,config,cert,'unrelated.app')
preview="package: name='dev.boothy.preview' versionCode='8' versionName='preview'\\napplication-label:'Boothy Preview'"
identity(preview,'dev.boothy.preview',True)
release_apk=preview.replace('Boothy Preview','Boothy')
identity(release_apk,'dev.boothy.preview',True,True)
rejects(identity,preview,'dev.boothy.app',True)
rejects(identity,preview.replace('Boothy Preview','Boothy Pilot'),'dev.boothy.preview',True)
rejects(identity,preview.replace("versionCode='8'","versionCode='7'"),'dev.boothy.preview',True)
rejects(identity,preview+'\\napplication-debuggable','dev.boothy.preview',True)
`;
const result=spawnSync('python3',['-c',code],{encoding:'utf8'});
assert.equal(result.status,0,result.stderr);
});
