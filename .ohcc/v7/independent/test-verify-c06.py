import copy, hashlib, importlib.util, json, pathlib, struct, tempfile, unittest, zlib
s=importlib.util.spec_from_file_location('verifier',pathlib.Path(__file__).with_name('verify-c06.py'));v=importlib.util.module_from_spec(s);s.loader.exec_module(v)
H='f'*40
def chunk(t,b):return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b)&0xffffffff)
def png(n,height=1):return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',1,height,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(bytes([0,n,0,0])*height))+chunk(b'IEND',b'')
class Tests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name);self.images=self.root/'png';self.images.mkdir();self.c=self.root/'contract.json';self.m=self.root/'manifest.json';self.expected=[];self.actual=[]
  for i in range(68):
   name=f'{i}.png';b=png(i);(self.images/name).write_bytes(b);r={'file':name,'view':f'v{i}','scheme':'light','viewportWidth':1,'viewportHeight':1,'fullPage':False};self.expected.append(r);self.actual.append({**r,'width':1,'height':1,'bytes':len(b),'sha256':v.digest(b),'crc32':f'{zlib.crc32(b)&0xffffffff:08x}'})
  self.write()
 def tearDown(self):self.tmp.cleanup()
 def write(self,head=H):
  self.c.write_text(json.dumps({'files':self.expected}));self.m.write_text(json.dumps({'sourceHead':head,'views':sorted({r['view'] for r in self.expected}),'files':self.actual}));self.pin=v.digest(self.c.read_bytes())
 def verify(self):return v.verify(self.c,self.m,self.images,self.pin,H)
 def test_valid(self):r=self.verify();self.assertTrue(r['integrityPass']);self.assertFalse(r['visualAcceptance']);self.assertEqual(r['verified'],68)
 def test_missing(self):self.actual.pop();self.write();self.assertFalse(self.verify()['integrityPass'])
 def test_extra(self):self.actual.append({**self.actual[0],'file':'extra.png','view':'extra'});self.write();self.assertFalse(self.verify()['integrityPass'])
 def test_duplicate_path(self):self.actual.append(self.actual[0]);self.write();self.assertRaises(ValueError,self.verify)
 def test_duplicate_tuple(self):self.actual[1]['view']=self.actual[0]['view'];self.write();self.assertRaises(ValueError,self.verify)
 def test_wrong_head(self):self.write('a'*40);self.assertRaises(ValueError,self.verify)
 def test_contract_hash(self):self.pin='0'*64;self.assertRaises(ValueError,self.verify)
 def test_wrong_hash(self):self.actual[0]['sha256']='0'*64;self.write();self.assertFalse(self.verify()['integrityPass'])
 def test_crc(self):p=self.images/'0.png';b=bytearray(p.read_bytes());b[-1]^=1;p.write_bytes(b);self.actual[0].update(sha256=v.digest(b),crc32=f'{zlib.crc32(b)&0xffffffff:08x}');self.write();self.assertEqual(self.verify()['errors'][0]['error'],'PNG chunk CRC')
 def test_dimension(self):self.actual[0]['viewportWidth']=self.expected[0]['viewportWidth']=2;self.write();self.assertFalse(self.verify()['integrityPass'])
 def test_declared_png_dimension(self):self.actual[0]['height']=2;self.write();self.assertEqual(self.verify()['errors'][0]['error'],'declared PNG dimensions mismatch')
 def test_incomplete_views(self):
  d=json.loads(self.m.read_text());d['views'].pop();self.m.write_text(json.dumps(d));self.assertRaises(ValueError,self.verify)
 def test_fullpage_policy(self):
  self.expected[0]['fullPage']=self.actual[0]['fullPage']=True;b=png(0,2);(self.images/'0.png').write_bytes(b);self.actual[0].update(height=2,bytes=len(b),sha256=v.digest(b),crc32=f'{zlib.crc32(b)&0xffffffff:08x}');self.write();self.assertTrue(self.verify()['integrityPass']);self.actual[0]['height']=1;self.write();self.assertFalse(self.verify()['integrityPass'])
 def test_unlisted_png(self):(self.images/'unlisted.png').write_bytes(png(0));self.assertFalse(self.verify()['integrityPass'])
 def test_encoded_state_matches(self):
  self.expected[0]['view']=self.actual[0]['view']='state-running';self.actual[0]['state']='running';self.write();self.assertTrue(self.verify()['integrityPass'])
 def test_encoded_state_missing(self):
  self.expected[0]['view']=self.actual[0]['view']='state-running';self.write();self.assertFalse(self.verify()['integrityPass'])
 def test_encoded_state_contradiction(self):
  self.expected[0]['view']=self.actual[0]['view']='state-running';self.actual[0]['state']='finished';self.write();self.assertFalse(self.verify()['integrityPass'])
 def test_old_32(self):self.expected=self.expected[:32];self.actual=self.actual[:32];self.write();self.assertRaises(ValueError,self.verify)
if __name__=='__main__':unittest.main(verbosity=2)
