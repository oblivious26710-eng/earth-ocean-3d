#!/usr/bin/env python3
"""Fetch WOA23 monthly surface temperature/salinity (0.25 deg) from NOAA ERDDAP,
average 2x2 to a 0.5 deg teaching grid, and write quantized arrays to data.npz.
Source datasets are the AOML ERDDAP mirrors of WOA23 decav monthly fields.
"""
import urllib.request, urllib.parse, io, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.io import netcdf_file

BASE="https://cwcgom.aoml.noaa.gov/erddap/griddap"
SETS={"temp":("WOA_TEMP_d48d_916b_3478","t_an"),"sal":("WOA_SAL_873e_726a_1b4d","s_an")}
MONTH_DATES=[f"1988-{m:02d}-16T00:00:00Z" for m in range(1,13)]  # climatology month stamps in source

def fetch(args):
    kind,mi=args; ds,var=SETS[kind]
    q=f"{var}[({MONTH_DATES[mi]})][(0.0)][(-89.875):(89.875)][(-179.875):(179.875)]"
    url=f"{BASE}/{ds}.nc?"+urllib.parse.quote(q,safe="()[]:,")
    cache=f"data-src/{kind}-{mi+1:02d}.nc"
    if os.path.exists(cache) and os.path.getsize(cache)>100000:
        raw=open(cache,"rb").read()
    else:
        req=urllib.request.Request(url,headers={"User-Agent":"earth-ocean-3d educational fetch"})
        raw=urllib.request.urlopen(req,timeout=180).read()
        open(cache,"wb").write(raw)
    f=netcdf_file(io.BytesIO(raw),mmap=False)
    a=np.array(f.variables[var].data,dtype=np.float64).reshape(720,1440)
    lat=np.array(f.variables['latitude'].data); lon=np.array(f.variables['longitude'].data)
    assert lat[0]==-89.875 and lon[0]==-179.875, (lat[:2],lon[:2])
    a[a>1e30]=np.nan
    # 2x2 nan-aware mean -> 360x720, lat centers -89.75..89.75 step .5
    b=a.reshape(360,2,720,2)
    out=np.nanmean(b,axis=(1,3))
    print(kind,mi+1,"bytes",len(raw),"valid",int(np.isfinite(out).sum()),"min",float(np.nanmin(out)),"max",float(np.nanmax(out)),flush=True)
    return kind,mi,out

os.makedirs("data-src",exist_ok=True)
res={}
with ThreadPoolExecutor(max_workers=4) as ex:
    for kind,mi,out in ex.map(fetch,[(k,m) for k in SETS for m in range(12)]):
        res.setdefault(kind,[None]*12)[mi]=out
temp=np.stack(res["temp"]); sal=np.stack(res["sal"])
np.savez_compressed("data-src/woa_monthly_0p5.npz",temp=temp,sal=sal)
print("saved",temp.shape,sal.shape)
# spot checks: nearest grid cell
def val(a,month,lat,lon):
    i=int(round((lat+89.75)/0.5)); j=int(round((lon+179.75)/0.5)); return float(a[month-1,i,j])
for name,lat,lon in [("赤道太平洋",0,-150),("黑潮",32,132),("墨西哥湾流",38,-70),("红海",22,38),("波罗的海",58,20),("北大西洋",45,-30),("南大洋",-55,90)]:
    print(name,"Jan T/S",round(val(temp,1,lat,lon),2),round(val(sal,1,lat,lon),2),"Jul T/S",round(val(temp,7,lat,lon),2),round(val(sal,7,lat,lon),2))
