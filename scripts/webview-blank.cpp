#include <windows.h>
#include <cstdio>
struct Callback : IUnknown {
 HRESULT QueryInterface(REFIID,void **out) override {*out=this;return S_OK;}
 ULONG AddRef() override{return 2;}
 ULONG Release() override{return 1;}
 virtual HRESULT STDMETHODCALLTYPE Invoke(HRESULT hr,void *obj)=0;
};
HWND host;
void *controller;
struct Ready : Callback {
 HRESULT Invoke(HRESULT hr,void *obj) override {
 if(FAILED(hr)) ExitProcess(hr);
 controller=obj;
 ((IUnknown*)obj)->AddRef();
 puts("ready");fflush(stdout);
 return S_OK;
 }
} ready;
struct Environment : Callback {
 HRESULT Invoke(HRESULT hr,void *obj) override {
 if(FAILED(hr)) ExitProcess(hr);
 return ((HRESULT(*)(void*,HWND,Callback*))(*(void***)obj)[3])(obj,host,&ready);
 }
} environment;
int main(){
 CoInitializeEx(NULL,COINIT_APARTMENTTHREADED);
 host=CreateWindowW(L"STATIC",L"NoSidian blank benchmark",WS_OVERLAPPEDWINDOW|WS_VISIBLE,0,0,1280,820,NULL,NULL,NULL,NULL);
 auto create=(HRESULT(*)(LPCWSTR,LPCWSTR,void*,Callback*))GetProcAddress(LoadLibraryW(L".\\WebView2Loader.dll"),"CreateCoreWebView2EnvironmentWithOptions");
 if(!create)return 1;
 if(FAILED(create(NULL,L".\\empty-profile",NULL,&environment)))return 2;
 SetTimer(host,1,12000,NULL);
 MSG m;
 while(GetMessage(&m,NULL,0,0)>0){
 if(m.message==WM_TIMER) break;
 TranslateMessage(&m);DispatchMessage(&m);
 }
 if(controller)((IUnknown*)controller)->Release();
 DestroyWindow(host);
 CoUninitialize();
}
