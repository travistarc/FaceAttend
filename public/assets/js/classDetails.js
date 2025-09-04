function send_android_path(path){
    console.log("Sending Android path to server:", path);
    fetch('/classroom/class-details',{
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            android_path: path
        })
    }).then(function(response){
        console.log("Android path sent successfully:", path);
        return response.text();
    }).then(function(data){
        console.log("Server response:", data);
    }).catch(function(error){
        console.error("Error sending Android path:", error);
    });
}

$(document).ready(function () {
    // Sync Android field value with server on page load
    // This ensures the server knows the current state of the Android field
    var androidInput = $('[name="androidAddress"]');
    if (androidInput.length > 0) {
        var currentValue = androidInput.val() || '';
        console.log('Page loaded - syncing Android field value with server:', currentValue);
        send_android_path(currentValue);
    }
    
    $('[name="androidAddress"]').on('input',function(){
        send_android_path(this.value)
    });

    $('.copy-code').on('click',function(){
        $('<textarea>').val($(this).data("code")).appendTo('body').select();
        document.execCommand('copy');
        $('textarea').remove();
        $(this).attr('data-original-title', "Copied: "+ $(this).data("code")).tooltip('show');
    });

    $('.copy-code').on('mouseleave',function(){
        $(this).attr('data-original-title', "Copy to clipboard");
    });

});