import socket,json,time
s=socket.create_connection(('localhost',9876),3);s.settimeout(4)
s.sendall(json.dumps({'code':'result={"hello":1}'}).encode()+b'\0')
print(s.recv(20000))
