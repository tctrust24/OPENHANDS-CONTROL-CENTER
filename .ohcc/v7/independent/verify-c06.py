#!/usr/bin/env python3
"""Independent exact coverage/integrity check. Does not certify visual behaviour.
Requires the genuine frozen contract, pinned by SHA256, and source HEAD from QA.
Contract/manifest normalized schemas: {files:[{file,view,scheme,width,height,state?,fullPage?},...]};
manifest also has sourceHead and each record sha256, bytes, crc32 (file CRC32).
No inference of required tuples from the manifest itself.
"""
import argparse, hashlib, json, pathlib, re, struct, sys, zlib

def digest(data): return hashlib.sha256(data).hexdigest()
def png(data):
    if data[:8] != b'\x89PNG\r\n\x1a\n': raise ValueError('PNG signature')
    pos=8; dims=None; idat=False; ended=False
    while pos < len(data):
        if pos+12 > len(data): raise ValueError('truncated chunk')
        n=struct.unpack_from('>I',data,pos)[0]; end=pos+n+12
        if end>len(data): raise ValueError('chunk length')
        typ=data[pos+4:pos+8]; payload=data[pos+8:pos+8+n]
        if zlib.crc32(typ+payload)&0xffffffff != struct.unpack_from('>I',data,pos+n+8)[0]: raise ValueError('PNG chunk CRC')
        if pos==8 and (typ!=b'IHDR' or n!=13): raise ValueError('IHDR')
        if typ==b'IHDR':
            if dims is not None or n!=13: raise ValueError('duplicate/invalid IHDR')
            dims=struct.unpack_from('>II',payload); 
            if not all(dims): raise ValueError('zero dimension')
        if typ==b'IDAT': idat=True
        if typ==b'IEND':
            if n or end!=len(data): raise ValueError('IEND/trailing bytes')
            ended=True; break
        pos=end
    if not dims or not idat or not ended: raise ValueError('missing PNG chunks')
    return dims

def rows(document, label):
    result={}
    for r in document['files']:
        name=r['file']
        if not isinstance(name,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._/-]*\.png',name) or any(x in ('.','..','') for x in name.split('/')): raise ValueError(label+' unsafe path')
        if name in result: raise ValueError(label+' duplicate path '+name)
        for k in ('view','scheme'):
            if not isinstance(r[k],str) or not r[k]: raise ValueError(label+' invalid '+k)
        for k in ('width','height'):
            if type(r[k]) is not int or r[k]<=0: raise ValueError(label+' invalid '+k)
        if 'fullPage' in r and type(r['fullPage']) is not bool: raise ValueError(label+' invalid fullPage')
        result[name]=r
    tuples=[(r['view'],r['scheme'],r['width'],r['height'],r.get('state')) for r in result.values()]
    if len(set(tuples))!=len(tuples): raise ValueError(label+' duplicate tuple')
    return result

def verify(contract_path, manifest_path, root, expected_contract_sha, expected_head):
    contract_bytes=contract_path.read_bytes()
    if digest(contract_bytes)!=expected_contract_sha: raise ValueError('contract SHA256 mismatch')
    if not re.fullmatch('[a-f0-9]{40}',expected_head): raise ValueError('invalid expected source HEAD')
    contract=rows(json.loads(contract_bytes),'contract'); raw=json.loads(manifest_path.read_bytes()); actual=rows(raw,'manifest')
    if len(contract)!=68: raise ValueError('contract must contain exactly 68 distinct tuples')
    if raw.get('sourceHead')!=expected_head: raise ValueError('source HEAD mismatch')
    missing=sorted(contract.keys()-actual.keys()); extra=sorted(actual.keys()-contract.keys()); errors=[]; good=0
    for name in sorted(contract.keys()&actual.keys()):
        e,a=contract[name],actual[name]
        try:
            for k in ('view','scheme','width','height','state','fullPage'):
                if e.get(k)!=a.get(k): raise ValueError('tuple mismatch: '+k)
            path=(root/name).resolve(strict=True)
            if not path.is_relative_to(root.resolve()) or not path.is_file(): raise ValueError('invalid artifact path')
            b=path.read_bytes()
            if type(a.get('bytes')) is not int or a['bytes']!=len(b): raise ValueError('size mismatch')
            if a.get('sha256')!=digest(b): raise ValueError('SHA256 mismatch')
            if a.get('crc32')!=format(zlib.crc32(b)&0xffffffff,'08x'): raise ValueError('file CRC32 mismatch')
            w,h=png(b)
            if w!=e['width'] or (h<e['height'] if e.get('fullPage',False) else h!=e['height']): raise ValueError('dimension mismatch')
            good+=1
        except (ValueError,OSError,KeyError) as err: errors.append({'file':name,'error':str(err)})
    disk={p.relative_to(root).as_posix() for p in root.rglob('*.png') if p.is_file()}
    unlisted=sorted(disk-actual.keys()); absent=sorted(actual.keys()-disk)
    return {'contract':len(contract),'manifest':len(actual),'verified':good,'missing':missing,'extra':extra,'unlistedPNG':unlisted,'absentPNG':absent,'errors':errors,'integrityPass':good==68 and not (missing or extra or unlisted or absent or errors),'visualAcceptance':False}

def main():
    p=argparse.ArgumentParser();p.add_argument('contract',type=pathlib.Path);p.add_argument('manifest',type=pathlib.Path);p.add_argument('root',type=pathlib.Path);p.add_argument('--contract-sha256',required=True);p.add_argument('--source-head',required=True);x=p.parse_args()
    try: result=verify(x.contract,x.manifest,x.root,x.contract_sha256,x.source_head)
    except (ValueError,OSError,KeyError,TypeError) as e: result={'integrityPass':False,'visualAcceptance':False,'error':str(e)}
    print(json.dumps(result,ensure_ascii=False));return 0 if result['integrityPass'] else 1
if __name__=='__main__': sys.exit(main())
